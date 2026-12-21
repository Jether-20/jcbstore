import "server-only";
import { prisma } from "@/lib/db";
import { refundEffect, type RefundItem } from "@/server/domain/refund";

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

type RefundRefusal = "NOT_FOUND" | "NOT_PAID" | "IN_PAYOUT_REQUEST";

export type RefundResult =
  | { ok: true; orderId: string; reversed: number; paidItems: number; paidCentavos: number }
  | { ok: false; reason: RefundRefusal };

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
 * 2. Lock the order's merchant earnings and commissions (`FOR UPDATE`, in id order) and refuse if
 *    any is in a `REQUESTED` payout. With the items locked, a payout request or "mark as paid"
 *    running at the same moment either finished first (seen here) or waits and then finds the items
 *    `REVERSED`, so it cannot slip past the check.
 * 3. Set the order (with the date) and every merchant order `REFUNDED`, with no status condition, so
 *    a merchant's ship or deliver running at the same moment cannot win.
 * 4. Set every item not yet `PAID` to `REVERSED` with one updateMany each (an `APPROVED` item too).
 *    `PAID` ones stay and are returned for the warning. Stock is not put back.
 */
export async function refundOrder(orderNumber: string, now = new Date()): Promise<RefundResult> {
  try {
    return await prisma.$transaction(async (tx) => {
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
      if (effect.blocked) throw new Refused("IN_PAYOUT_REQUEST");

      await tx.order.update({ where: { id: order.id }, data: { status: "REFUNDED", refundedAt: now } });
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
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    throw err;
  }
}
