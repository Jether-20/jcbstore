import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { splitLine } from "@/server/domain/split";
import { paymentEventSchema, type PaymentEvent } from "@/server/payments/events";
import { verifySignature } from "@/server/payments/signature";

/** HTTP status and a short result, for the webhook route and for logs. */
export type WebhookResult = { status: number; result: "processed" | "ignored" | "duplicate" | "failed" | "rejected" };

type Outcome = "PROCESSED" | "IGNORED";
type Tx = Prisma.TransactionClient;

/** The stock of a product ran out between checkout and payment (FR-ORD-11). */
class StockRanOut extends Error {}

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === "P2002";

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
 * 3. Paid: order → PAID, stock reduced only if enough is left, prices and rates locked on each item,
 *    merchant orders → TO_SHIP, the bought products leave the customer's cart. All or nothing.
 *    Failed or expired: order and merchant orders → CANCELLED. Only a PENDING order changes.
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
    // A second delivery of an event that is being stored right now: the first one wins.
    if (isUniqueViolation(err)) return { status: 200, result: "duplicate" };
    const message = err instanceof StockRanOut ? err.message : "Processing failed";
    console.error(`payment webhook: event ${event.id} failed`, err);
    await prisma.webhookEvent
      .upsert({
        where: { id: event.id },
        create: { id: event.id, type: event.type, payload: event, status: "FAILED", error: message },
        update: { status: "FAILED", error: message },
      })
      .catch((e) => console.error("payment webhook: could not store the failed event", e));
    // Stock will not come back by retrying at once; anything else may be worth a retry.
    return { status: err instanceof StockRanOut ? 200 : 500, result: "failed" };
  }
}

async function processEvent(tx: Tx, event: PaymentEvent, now: Date): Promise<WebhookResult["result"]> {
  const existing = await tx.webhookEvent.findUnique({ where: { id: event.id }, select: { status: true } });
  if (existing && existing.status !== "FAILED") return "duplicate";
  // Store the event first: a second delivery at the same time waits on this row, then sees it.
  if (existing) await tx.webhookEvent.update({ where: { id: event.id }, data: { status: "PROCESSED", error: null } });
  else await tx.webhookEvent.create({ data: { id: event.id, type: event.type, payload: event, status: "PROCESSED" } });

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
      merchantOrders: {
        select: {
          items: { select: { id: true, productId: true, productName: true, quantity: true, lineTotalCentavos: true } },
        },
      },
    },
  });
  if (!order) return "IGNORED";
  // Only a PENDING order is paid. The update locks the order row, so two events cannot both pay it.
  const claimed = await tx.order.updateMany({
    where: { id: order.id, status: "PENDING" },
    data: { status: "PAID", paidAt: now },
  });
  if (claimed.count === 0) return "IGNORED";

  const items = order.merchantOrders.flatMap((mo) => mo.items);
  const [settings, products] = await Promise.all([
    tx.setting.findUniqueOrThrow({ where: { id: 1 }, select: { platformFeeBps: true } }),
    tx.product.findMany({
      where: { id: { in: items.map((i) => i.productId) } },
      select: { id: true, commissionRateBps: true },
    }),
  ]);
  const rate = new Map(products.map((p) => [p.id, p.commissionRateBps]));

  for (const item of items) {
    const reduced = await tx.product.updateMany({
      where: { id: item.productId, stock: { gte: item.quantity } },
      data: { stock: { decrement: item.quantity } },
    });
    if (reduced.count === 0) throw new StockRanOut(`Stock ran out for "${item.productName}"`);

    const commissionRateBps = rate.get(item.productId) ?? 0;
    // Referral re-check and commissions come with US-24 (Sprint 3); until then there is no referral.
    const split = splitLine(item.lineTotalCentavos, settings.platformFeeBps, commissionRateBps, false);
    await tx.orderItem.update({
      where: { id: item.id },
      data: { platformFeeBps: settings.platformFeeBps, commissionRateBps, ...split },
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
