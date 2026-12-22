import "server-only";
import { prisma } from "@/lib/db";
import { isReturnWindowClosed, refundEffect, returnWindowEnd, type RefundItem } from "@/server/domain/refund";

/** Admin order lists show 10 orders per page (US-39, US-32). */
export const ADMIN_ORDERS_PER_PAGE = 10;

export function countAllOrders() {
  return prisma.order.count();
}

/** One page of all orders, newest first (FR-ADM-06). Admin only: callers check requireAdmin. */
export function listAllOrders(page: number) {
  return prisma.order.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ADMIN_ORDERS_PER_PAGE,
    take: ADMIN_ORDERS_PER_PAGE,
    select: {
      refundNeededAt: true,
      orderNumber: true,
      createdAt: true,
      status: true,
      totalCentavos: true,
      shippingName: true,
      _count: { select: { merchantOrders: true } },
    },
  });
}

/** One order with its merchant orders, items and money split, for the admin (FR-ADM-06, 09). */
export function getAdminOrder(orderNumber: string) {
  return prisma.order.findUnique({
    where: { orderNumber },
    select: {
      orderNumber: true,
      status: true,
      totalCentavos: true,
      createdAt: true,
      paidAt: true,
      cancelledAt: true,
      refundedAt: true,
      // US-43: who refunded the order and the GCash reference (empty before US-43).
      refundReference: true,
      refundedBy: { select: { name: true, email: true } },
      // US-41: a payment that could not be applied, waiting for the admin to return it.
      refundNeededAt: true,
      refundNeededReason: true,
      refundDueCentavos: true,
      shippingName: true,
      shippingAddress: true,
      shippingPhone: true,
      customer: { select: { email: true } },
      affiliate: { select: { code: true } },
      merchantOrders: {
        orderBy: { merchant: { storeName: "asc" } },
        select: {
          id: true,
          status: true,
          subtotalCentavos: true,
          shippedAt: true,
          deliveredAt: true,
          merchant: { select: { storeName: true } },
          // For the refund warning (US-32): what the merchant and affiliate earn, and whether it is paid.
          earning: { select: { status: true, payoutId: true, amountCentavos: true } },
          commission: { select: { status: true, payoutId: true, amountCentavos: true } },
          items: {
            orderBy: [{ productName: "asc" }, { id: "asc" }],
            select: {
              id: true,
              productName: true,
              unitPriceCentavos: true,
              quantity: true,
              lineTotalCentavos: true,
              platformFeeCentavos: true,
              commissionCentavos: true,
              merchantEarningCentavos: true,
            },
          },
        },
      },
    },
  });
}

/**
 * An admin marks a SHIPPED merchant order DELIVERED when the merchant does not (US-39, FR-ADM-09).
 * Only a merchant order still SHIPPED, of a PAID order, changes. The merchant's 24-hour wait does
 * not apply: the admin is the remedy. Returns whether it changed.
 */
export async function markDeliveredByAdmin(id: string, now = new Date()): Promise<boolean> {
  const { count } = await prisma.merchantOrder.updateMany({
    where: { id, status: "SHIPPED", order: { status: "PAID" } },
    data: { status: "DELIVERED", deliveredAt: now },
  });
  return count === 1;
}

type RefundRefusal = "NOT_FOUND" | "NOT_PAID" | "RETURN_WINDOW_CLOSED" | "IN_PAYOUT_REQUEST" | "DUPLICATE_REFERENCE";

export type RefundResult =
  | { ok: true; orderId: string; reversed: number; paidItems: number; paidCentavos: number }
  | { ok: false; reason: RefundRefusal };

/**
 * A unique violation on the refund reference only (US-43 security review L1), not any unique column.
 * With the pg adapter, Prisma 7 names the index in `meta.driverAdapterError.cause.constraint` and in
 * the message ("orders_refund_reference_key").
 */
function isRefundReferenceTaken(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: unknown; meta?: unknown; message?: unknown };
  if (e.code !== "P2002") return false;
  return /refund_?reference/i.test(`${JSON.stringify(e.meta ?? null)} ${String(e.message ?? "")}`);
}

export type CheckRefundResult =
  { ok: true; windowEndsAt: Date | null } | { ok: false; reason: Exclude<RefundRefusal, "DUPLICATE_REFERENCE"> };

/**
 * Read-only check the refund dialog runs when it opens, before the admin sends money (US-43 security
 * review M1, like checkPayout): the same rules as refundOrder (still `PAID`, return window open, no
 * item approved, paid or in a payout request), without locking or changing anything. refundOrder
 * checks everything again.
 */
export async function checkRefund(orderNumber: string, now = new Date()): Promise<CheckRefundResult> {
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    select: {
      status: true,
      merchantOrders: {
        select: {
          deliveredAt: true,
          earning: { select: { status: true, payoutId: true, amountCentavos: true } },
          commission: { select: { status: true, payoutId: true, amountCentavos: true } },
        },
      },
    },
  });
  if (!order) return { ok: false, reason: "NOT_FOUND" };
  if (order.status !== "PAID") return { ok: false, reason: "NOT_PAID" };
  const items = order.merchantOrders.flatMap((mo) =>
    [mo.earning, mo.commission].filter((item): item is RefundItem => item !== null),
  );
  const effect = refundEffect(items);
  const { returnWindowDays } = await prisma.setting.findUniqueOrThrow({
    where: { id: 1 },
    select: { returnWindowDays: true },
  });
  const deliveredAts = order.merchantOrders.map((mo) => mo.deliveredAt);
  if (effect.released || isReturnWindowClosed(deliveredAts, returnWindowDays, now)) {
    return { ok: false, reason: "RETURN_WINDOW_CLOSED" };
  }
  if (effect.blocked) return { ok: false, reason: "IN_PAYOUT_REQUEST" };
  return { ok: true, windowEndsAt: returnWindowEnd(deliveredAts, returnWindowDays) };
}

class Refused extends Error {
  constructor(readonly reason: RefundRefusal) {
    super(reason);
  }
}

type ItemRow = { status: RefundItem["status"]; payout_id: string | null; amount_centavos: number };
const toItem = (row: ItemRow): RefundItem => ({
  status: row.status,
  payoutId: row.payout_id,
  amountCentavos: row.amount_centavos,
});

/**
 * An admin refunds a full `PAID` order (US-32, FR-ADM-06, FR-PAY-07, BR-11, docs/04 Refunds), in
 * one transaction:
 *
 * 1. Lock the order row and refuse unless it is still `PAID` (two admins wait for each other).
 * 2. Lock the order's merchant earnings and commissions (`FOR UPDATE`, in id order). Then refuse
 *    when the return window has passed (US-44): a merchant order was delivered the window or more
 *    ago, timed after the locks (not when the admin clicked), or any item is already `APPROVED` or
 *    `PAID`. The second check holds through the row locks whatever the clocks say, so an approval
 *    that won the race also closes the refund (US-44 security review L1). The merchant, not the
 *    platform, carries a refund. A delivery saved at this moment is dated now, so it can only keep
 *    the window open. Refuse too if any item is in a `REQUESTED` payout. With the items locked, a payout request or "mark as paid"
 *    running at the same moment either finished first (seen here) or waits and then finds the items
 *    `REVERSED`, so it cannot slip past the check.
 * 3. Set the order `REFUNDED` with the date, the admin and the GCash refund reference (US-43; a
 *    reference already used on another refund is refused by the unique index), and every merchant order `REFUNDED`, with no status condition, so
 *    a merchant's ship or deliver running at the same moment cannot win.
 * 4. Set every item not yet `PAID` to `REVERSED` with one updateMany each (an `APPROVED` item too).
 *    `PAID` ones stay and are returned for the warning. Stock is not put back.
 *
 * The payout paths lock an affiliate's commissions in no fixed order, so on an order with several
 * merchants a rare deadlock is possible (US-32 security review). Postgres aborts one side; the
 * refund is then retried once from the start, which is safe because nothing was saved.
 */
export async function refundOrder(
  orderNumber: string,
  refund: { adminId: string; reference: string },
  now?: Date,
): Promise<RefundResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      // Without a fixed time (tests), each attempt reads the clock after taking its locks.
      return await refundOnce(orderNumber, refund, now);
    } catch (err) {
      if (attempt >= REFUND_ATTEMPTS || !isDeadlock(err)) throw err;
      console.warn(JSON.stringify({ event: "order.refund_deadlock_retry", orderNumber, attempt }));
    }
  }
}

const REFUND_ATTEMPTS = 2;

/** Prisma reports a deadlock as P2034, or as the Postgres code 40P01 on a raw query. */
function isDeadlock(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: unknown; meta?: { code?: unknown }; cause?: unknown; message?: unknown };
  if (e.code === "P2034" || e.code === "40P01" || e.meta?.code === "40P01") return true;
  if (typeof e.message === "string" && e.message.includes("deadlock detected")) return true;
  return e.cause !== undefined && e.cause !== err && isDeadlock(e.cause);
}

async function refundOnce(
  orderNumber: string,
  refund: { adminId: string; reference: string },
  fixedNow: Date | undefined,
): Promise<RefundResult> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const [order] = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM orders WHERE order_number = ${orderNumber} FOR UPDATE`;
        if (!order) throw new Refused("NOT_FOUND");
        if (order.status !== "PAID") throw new Refused("NOT_PAID");

        // One after the other: an interactive transaction runs on one connection.
        const earnings = await tx.$queryRaw<ItemRow[]>`
        SELECT e.status::text AS status, e.payout_id::text AS payout_id, e.amount_centavos
        FROM merchant_earnings e JOIN merchant_orders mo ON mo.id = e.merchant_order_id
        WHERE mo.order_id = ${order.id}::uuid ORDER BY e.id FOR UPDATE OF e`;
        const commissions = await tx.$queryRaw<ItemRow[]>`
        SELECT c.status::text AS status, c.payout_id::text AS payout_id, c.amount_centavos
        FROM commissions c JOIN merchant_orders mo ON mo.id = c.merchant_order_id
        WHERE mo.order_id = ${order.id}::uuid ORDER BY c.id FOR UPDATE OF c`;
        const effect = refundEffect([...earnings, ...commissions].map(toItem));

        const { returnWindowDays } = await tx.setting.findUniqueOrThrow({
          where: { id: 1 },
          select: { returnWindowDays: true },
        });
        const delivered = await tx.merchantOrder.findMany({
          where: { orderId: order.id },
          select: { deliveredAt: true },
        });
        const now = fixedNow ?? new Date();
        const deliveredAts = delivered.map((mo) => mo.deliveredAt);
        if (effect.released || isReturnWindowClosed(deliveredAts, returnWindowDays, now)) {
          throw new Refused("RETURN_WINDOW_CLOSED");
        }
        if (effect.blocked) throw new Refused("IN_PAYOUT_REQUEST");

        // One GCash transfer is one payout or one refund, never both (US-43 security review L2).
        const usedByPayout = await tx.payout.findFirst({
          where: { reference: refund.reference },
          select: { id: true },
        });
        if (usedByPayout) throw new Refused("DUPLICATE_REFERENCE");
        // US-43: who refunded it and the GCash reference of the money returned (unique).
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "REFUNDED",
            refundedAt: now,
            refundedById: refund.adminId,
            refundReference: refund.reference,
          },
        });
        await tx.merchantOrder.updateMany({ where: { orderId: order.id }, data: { status: "REFUNDED" } });
        const unpaid = { merchantOrder: { orderId: order.id }, status: { not: "PAID" as const } };
        const reversedEarnings = await tx.merchantEarning.updateMany({ where: unpaid, data: { status: "REVERSED" } });
        const reversedCommissions = await tx.commission.updateMany({ where: unpaid, data: { status: "REVERSED" } });

        return {
          ok: true as const,
          orderId: order.id,
          reversed: reversedEarnings.count + reversedCommissions.count,
          paidItems: effect.paidItems,
          paidCentavos: effect.paidCentavos,
        };
      },
      // Waiting on the locks of a payment or payout transaction can take longer than the 5 s default.
      { timeout: 15_000 },
    );
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    // The reference is already saved on another refund: one transfer settles one refund (US-43).
    if (isRefundReferenceTaken(err)) return { ok: false, reason: "DUPLICATE_REFERENCE" };
    throw err;
  }
}

/** Orders flagged for a refund (US-41), oldest first, for the admin orders page and dashboard. */
export function listOrdersNeedingRefund() {
  return prisma.order.findMany({
    where: { status: "PENDING", refundNeededAt: { not: null } },
    orderBy: [{ refundNeededAt: "asc" }, { id: "asc" }],
    take: 50,
    select: { orderNumber: true, refundNeededAt: true, refundDueCentavos: true, customer: { select: { email: true } } },
  });
}

export function countOrdersNeedingRefund() {
  return prisma.order.count({ where: { status: "PENDING", refundNeededAt: { not: null } } });
}

export type FlaggedRefundResult =
  | { ok: true; orderId: string; refundDueCentavos: number }
  | { ok: false; reason: "NOT_FOUND" | "NOT_FLAGGED" | "DUPLICATE_REFERENCE" };

/** Read-only: the order is still flagged and waiting (US-41), checked when the dialog opens. */
export async function checkFlaggedRefund(
  orderNumber: string,
): Promise<{ ok: true; refundDueCentavos: number } | { ok: false; reason: "NOT_FOUND" | "NOT_FLAGGED" }> {
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    select: { status: true, refundDueCentavos: true },
  });
  if (!order) return { ok: false, reason: "NOT_FOUND" };
  if (order.status !== "PENDING" || order.refundDueCentavos === null) return { ok: false, reason: "NOT_FLAGGED" };
  return { ok: true, refundDueCentavos: order.refundDueCentavos };
}

/**
 * The admin records the refund of a flagged order (US-41, FR-ORD-11) after returning the money in
 * GCash, in one transaction: lock the order and refuse unless it is still `PENDING` and flagged (two
 * admins wait for each other; the second is refused), refuse a reference already saved on a payout,
 * then set the order `REFUNDED` with the date, the admin and the reference (unique, as in US-43) and
 * its merchant orders `REFUNDED`. The order was never paid in the shop: there is no stock, earning or
 * commission to undo.
 */
export async function recordFlaggedRefund(
  orderNumber: string,
  refund: { adminId: string; reference: string },
  now = new Date(),
): Promise<FlaggedRefundResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ id: string; status: string; refund_due_centavos: number | null }[]>`
        SELECT id, status, refund_due_centavos FROM orders WHERE order_number = ${orderNumber} FOR UPDATE`;
      if (!order) throw new Refused("NOT_FOUND");
      if (order.status !== "PENDING" || order.refund_due_centavos === null) throw new FlaggedRefused("NOT_FLAGGED");
      const usedByPayout = await tx.payout.findFirst({ where: { reference: refund.reference }, select: { id: true } });
      if (usedByPayout) throw new Refused("DUPLICATE_REFERENCE");
      await tx.order.update({
        where: { id: order.id },
        data: { status: "REFUNDED", refundedAt: now, refundedById: refund.adminId, refundReference: refund.reference },
      });
      await tx.merchantOrder.updateMany({ where: { orderId: order.id }, data: { status: "REFUNDED" } });
      return { ok: true as const, orderId: order.id, refundDueCentavos: order.refund_due_centavos };
    });
  } catch (err) {
    if (err instanceof FlaggedRefused) return { ok: false, reason: err.reason };
    if (err instanceof Refused && (err.reason === "NOT_FOUND" || err.reason === "DUPLICATE_REFERENCE")) {
      return { ok: false, reason: err.reason };
    }
    if (isRefundReferenceTaken(err)) return { ok: false, reason: "DUPLICATE_REFERENCE" };
    throw err;
  }
}

class FlaggedRefused extends Error {
  constructor(readonly reason: "NOT_FLAGGED") {
    super(reason);
  }
}
