import "server-only";
import { formatPeso } from "@/server/domain/money";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { splitOrder, validReferral } from "@/server/domain/split";
import { paymentEventSchema, type PaymentEvent } from "@/server/payments/events";
import { verifySignature } from "@/server/payments/signature";

/** HTTP status and a short result, for the webhook route and for logs. */
export type WebhookResult = { status: number; result: "processed" | "ignored" | "duplicate" | "failed" | "rejected" };

type Outcome = "PROCESSED" | "IGNORED";
type Tx = Prisma.TransactionClient;

/**
 * A payment that cannot be applied, and will not succeed by retrying at once: stock ran out (FR-ORD-11),
 * a product or its store is no longer available, or the amount paid is not the order total. Nothing
 * changes; the event is stored FAILED with this message, and the money is recorded to be returned
 * (US-41).
 */
class CannotApplyPayment extends Error {
  constructor(
    readonly reason: "STOCK_OUT" | "NOT_ON_SALE" | "WRONG_AMOUNT",
    message: string,
  ) {
    super(message);
  }
}

/**
 * A paid event whose checkout id is on no order (US-41 post-merge review L1): money may have arrived,
 * so it is stored FAILED, logged and answered 500, never ignored.
 */
class UnknownCheckout extends Error {}

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === "P2002";

/**
 * A second delivery of an event stored at the same moment: the unique id of `webhook_events`.
 * Any other unique clash (an earning or a commission) is a real failure, stored and retried.
 */
const isDuplicateEvent = (err: unknown) =>
  isUniqueViolation(err) && (err as { meta?: { modelName?: unknown } }).meta?.modelName === "WebhookEvent";

/** The secret every payment event is signed with. Missing is a setup error. */
export function webhookSecret(): string {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) throw new Error("PAYMENT_WEBHOOK_SECRET is missing or shorter than 32 characters");
  return secret;
}

/**
 * Handles one payment event (US-16, FR-ORD-05–07, BR-06, NFR-SEC-04/05, NFR-DATA-01/02). Used by
 * `POST /api/webhooks/payment` and, in-process, by the simulated GCash page. `body` is the exact text
 * that was signed.
 *
 * 1. The signature is checked; a bad one is refused (401) and logged.
 * 2. The event is stored by its id in the same transaction as its effects, so the same event twice
 *    changes nothing the second time. An event that failed before may be tried again.
 * 3. Paid: the amount must be the order total and every product still on sale; order → PAID, stock
 *    reduced only if enough is left, prices and rates locked on each item, merchant orders → TO_SHIP,
 *    one PENDING merchant earning per merchant order and, with a referral that is still valid, one
 *    PENDING commission (US-24); the bought products leave the customer's cart. All or nothing.
 *    Failed or expired: order and merchant orders → CANCELLED. Only a PENDING order changes.
 * 4. A paid event that cannot be applied, or arrives for an order no longer waiting for payment, is
 *    saved as an unapplied payment to be returned by an admin, and a waiting order is cancelled (US-41).
 */
export async function handlePaymentWebhook(
  body: string,
  signature: string | null,
  now = new Date(),
): Promise<WebhookResult> {
  let secret: string;
  try {
    secret = webhookSecret();
  } catch (err) {
    console.error("payment webhook:", err instanceof Error ? err.message : err);
    return { status: 500, result: "failed" };
  }

  const check = verifySignature(body, signature, secret, now);
  if (!check.ok) {
    console.warn(`payment webhook rejected: signature ${check.reason}`);
    return { status: 401, result: "rejected" };
  }

  let event: PaymentEvent;
  try {
    event = paymentEventSchema.parse(JSON.parse(body));
  } catch {
    console.warn("payment webhook rejected: not a valid payment event");
    return { status: 400, result: "rejected" };
  }

  try {
    const outcome = await prisma.$transaction((tx) => processEvent(tx, event, now), { timeout: 15_000 });
    return { status: 200, result: outcome };
  } catch (err) {
    if (isDuplicateEvent(err)) return await answerDuplicate(event);
    console.error(`payment webhook: event ${event.id} failed`, err);
    try {
      const recorded = await prisma.$transaction((tx) => recordFailure(tx, event, err, now), { timeout: 15_000 });
      if (!recorded) return { status: 200, result: "duplicate" };
    } catch (e) {
      // Nothing was saved: 500, so the provider sends the event again (US-41 security review M2).
      console.error(`payment webhook: could not record the failure of event ${event.id}`, e);
      return { status: 500, result: "failed" };
    }
    // A payment that cannot be applied will not work by retrying at once; anything else may.
    return { status: err instanceof CannotApplyPayment ? 200 : 500, result: "failed" };
  }
}

/**
 * Another delivery stored this event at the same moment. Only a finished event is a duplicate; if
 * the other delivery failed, answer 500 so the provider keeps sending it (US-41 post-merge review L2).
 */
async function answerDuplicate(event: PaymentEvent): Promise<WebhookResult> {
  try {
    const stored = await prisma.webhookEvent.findUnique({ where: { id: event.id }, select: { status: true } });
    if (stored && stored.status !== "FAILED") return { status: 200, result: "duplicate" };
  } catch (err) {
    console.error(`payment webhook: could not read event ${event.id}`, err);
  }
  return { status: 500, result: "failed" };
}

async function processEvent(tx: Tx, event: PaymentEvent, now: Date): Promise<WebhookResult["result"]> {
  const existing = await tx.webhookEvent.findUnique({ where: { id: event.id }, select: { status: true } });
  if (existing && existing.status !== "FAILED") return "duplicate";
  // Store the event first: a second delivery at the same time waits on this row, then sees it.
  if (existing) {
    // Retrying a FAILED event: only if it is still FAILED once this row is locked (another retry may have won).
    const retried = await tx.webhookEvent.updateMany({
      where: { id: event.id, status: "FAILED" },
      data: { status: "PROCESSED", error: null },
    });
    if (retried.count === 0) return "duplicate";
  } else {
    await tx.webhookEvent.create({ data: { id: event.id, type: event.type, payload: event, status: "PROCESSED" } });
  }

  const outcome = event.type === "payment.paid" ? await confirmPaid(tx, event, now) : await cancel(tx, event, now);
  if (outcome === "IGNORED") await tx.webhookEvent.update({ where: { id: event.id }, data: { status: "IGNORED" } });
  return outcome === "PROCESSED" ? "processed" : "ignored";
}

async function confirmPaid(tx: Tx, event: PaymentEvent, now: Date): Promise<Outcome> {
  const order = await tx.order.findUnique({
    where: { paymongoCheckoutId: event.data.checkoutId },
    select: {
      id: true,
      customerId: true,
      totalCentavos: true,
      affiliate: { select: { id: true, userId: true, status: true } },
      merchantOrders: {
        select: {
          id: true,
          merchantId: true,
          merchant: { select: { userId: true } },
          items: { select: { id: true, productId: true, productName: true, quantity: true, lineTotalCentavos: true } },
        },
      },
    },
  });
  if (!order) throw new UnknownCheckout("No order has this checkout id");
  // Only a PENDING order is paid. The update locks the order row, so two events cannot both pay it.
  const claimed = await tx.order.updateMany({
    where: { id: order.id, status: "PENDING" },
    data: { status: "PAID", paidAt: now },
  });
  if (claimed.count === 0) {
    // US-41 (security review M1): the order no longer waits for payment (cancelled, paid by another
    // event, refunded) but this money arrived: record it to be returned. Once per event.
    await recordUnapplied(tx, event, "ORDER_CLOSED", "The order was no longer waiting for payment", now);
    return "IGNORED";
  }
  if (event.data.amountCentavos !== order.totalCentavos) {
    throw new CannotApplyPayment(
      "WRONG_AMOUNT",
      `Amount paid ${formatPeso(event.data.amountCentavos)} is not the order total ${formatPeso(order.totalCentavos)}`,
    );
  }

  // Same order for every payment (by product id), so two payments never lock the same rows in opposite order.
  const items = order.merchantOrders.flatMap((mo) => mo.items).sort((a, b) => (a.productId < b.productId ? -1 : 1));
  const [settings, products] = await Promise.all([
    tx.setting.findUniqueOrThrow({ where: { id: 1 }, select: { platformFeeBps: true } }),
    tx.product.findMany({
      where: { id: { in: items.map((i) => i.productId) } },
      select: { id: true, commissionRateBps: true, isActive: true, merchant: { select: { status: true } } },
    }),
  ]);
  const byId = new Map(products.map((p) => [p.id, p]));

  for (const item of items) {
    const product = byId.get(item.productId);
    // The store sells only active products of approved merchants (docs/04 3.3): also at payment.
    if (!product?.isActive || product.merchant.status !== "APPROVED") {
      throw new CannotApplyPayment("NOT_ON_SALE", `"${item.productName}" is no longer available`);
    }
    const reduced = await tx.product.updateMany({
      where: { id: item.productId, stock: { gte: item.quantity } },
      data: { stock: { decrement: item.quantity } },
    });
    if (reduced.count === 0) throw new CannotApplyPayment("STOCK_OUT", `Stock ran out for "${item.productName}"`);
  }

  // The referral set at checkout is checked again now (BR-10): still approved and not the buyer.
  const referral = validReferral(
    order.affiliate && {
      affiliateId: order.affiliate.id,
      affiliateUserId: order.affiliate.userId,
      approved: order.affiliate.status === "APPROVED",
    },
    order.customerId,
  );
  // An order whose referral no longer counts is not a referred order.
  if (order.affiliate && !referral) {
    await tx.order.update({ where: { id: order.id }, data: { affiliateId: null } });
  }

  // Rates are locked now (BR-09): the platform fee from Setting, each product's current commission rate.
  const split = splitOrder({
    platformFeeBps: settings.platformFeeBps,
    referral,
    merchantOrders: order.merchantOrders.map((mo) => ({
      id: mo.id,
      merchantId: mo.merchantId,
      merchantUserId: mo.merchant.userId,
      items: mo.items.map((i) => ({
        id: i.id,
        lineTotalCentavos: i.lineTotalCentavos,
        commissionRateBps: byId.get(i.productId)!.commissionRateBps,
      })),
    })),
  });
  for (const { id, ...values } of split.items) {
    await tx.orderItem.update({ where: { id }, data: values });
  }
  // One per merchant order (unique merchantOrderId): a repeated event cannot add a second one.
  await tx.merchantEarning.createMany({
    data: split.earnings.map((e) => ({ ...e, status: "PENDING" as const, createdAt: now })),
  });
  if (split.commissions.length > 0) {
    await tx.commission.createMany({
      data: split.commissions.map((c) => ({ ...c, status: "PENDING" as const, createdAt: now })),
    });
  }

  await tx.merchantOrder.updateMany({ where: { orderId: order.id }, data: { status: "TO_SHIP" } });
  await tx.cartItem.deleteMany({
    where: { userId: order.customerId, productId: { in: items.map((i) => i.productId) } },
  });
  return "PROCESSED";
}

async function cancel(tx: Tx, event: PaymentEvent, now: Date): Promise<Outcome> {
  const order = await tx.order.findUnique({
    where: { paymongoCheckoutId: event.data.checkoutId },
    select: { id: true },
  });
  if (!order) return "IGNORED";
  const cancelled = await tx.order.updateMany({
    where: { id: order.id, status: "PENDING" },
    data: { status: "CANCELLED", cancelledAt: now },
  });
  if (cancelled.count === 0) return "IGNORED";
  await tx.merchantOrder.updateMany({ where: { orderId: order.id }, data: { status: "CANCELLED" } });
  return "PROCESSED";
}

/**
 * US-41 (FR-ORD-11, security review H1, M1, M2): a payment the shop received but could not apply.
 * Locks the order, saves one `UnappliedPayment` for the event (a resent or retried event adds
 * nothing: the event id is unique), and cancels the order if it still waits for payment, so it can
 * never be paid again or paid by a retry after a restock. Nothing was sold and no stock was taken.
 * Works whatever the order's status, so a cancel at the same moment cannot hide the money.
 */
async function recordUnapplied(
  tx: Tx,
  event: PaymentEvent,
  reason: "STOCK_OUT" | "NOT_ON_SALE" | "WRONG_AMOUNT" | "ORDER_CLOSED",
  detail: string,
  now: Date,
) {
  const [order] = await tx.$queryRaw<{ id: string; status: string }[]>`
    SELECT id, status::text AS status FROM orders WHERE paymongo_checkout_id = ${event.data.checkoutId} FOR UPDATE`;
  if (!order) return;
  const { count } = await tx.unappliedPayment.createMany({
    data: [
      {
        eventId: event.id,
        orderId: order.id,
        amountCentavos: event.data.amountCentavos,
        reason,
        detail,
        receivedAt: now,
      },
    ],
    skipDuplicates: true,
  });
  if (order.status === "PENDING") {
    await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED", cancelledAt: now } });
    await tx.merchantOrder.updateMany({ where: { orderId: order.id }, data: { status: "CANCELLED" } });
  }
  if (count === 1) {
    console.warn(JSON.stringify({ event: "payment.unapplied", paymentEventId: event.id, orderId: order.id, reason }));
  }
}

/**
 * Saves a failure after its transaction was undone, in one new transaction: the event FAILED with
 * the error and, for a payment that cannot be applied, the money to return (`recordUnapplied`).
 * The event row is locked first (event, then order, like `processEvent`). If another delivery of the
 * same event succeeded meanwhile, nothing is saved and it returns false: a payment is never both
 * applied and recorded as owed back (US-41 post-merge review M1).
 */
async function recordFailure(tx: Tx, event: PaymentEvent, err: unknown, now: Date): Promise<boolean> {
  const error = err instanceof CannotApplyPayment || err instanceof UnknownCheckout ? err.message : "Processing failed";
  await tx.webhookEvent.createMany({
    data: [{ id: event.id, type: event.type, payload: event, status: "FAILED", error }],
    skipDuplicates: true,
  });
  const locked = await tx.webhookEvent.updateMany({ where: { id: event.id, status: "FAILED" }, data: { error } });
  if (locked.count === 0) return false;
  if (err instanceof CannotApplyPayment) await recordUnapplied(tx, event, err.reason, err.message, now);
  return true;
}
