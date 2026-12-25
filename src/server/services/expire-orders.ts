import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { UNPAID_ORDER_HOURS } from "@/server/domain/checkout";

const BATCH = 100;
/** At most this many batches per run; the next hourly run takes the rest. */
const MAX_BATCHES = 20;

/**
 * Cancels orders still `PENDING` 24 hours after they were placed, with their merchant orders
 * (TS-12b, Product Owner decision Dec 25). They hold no stock, so nothing is given back. Each update
 * changes an order only while it is still `PENDING`, so an order being paid at the same moment is
 * either paid (and left alone) or cancelled first, and then the payment is recorded to be returned
 * (US-41). An order with a paid event that failed is left alone: its money arrived, and the provider's
 * next try may still pay it (security review L4). Returns how many were cancelled.
 */
export async function expireUnpaidOrders(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - UNPAID_ORDER_HOURS * 60 * 60 * 1000);
  let cancelled = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const old = await prisma.$queryRaw<{ id: string }[]>`
      SELECT o.id FROM orders o
      WHERE o.status = 'PENDING' AND o.created_at <= ${cutoff}
        AND NOT EXISTS (
          SELECT 1 FROM webhook_events e
          WHERE e.status = 'FAILED' AND e.type = 'payment.paid'
            AND e.payload->'data'->>'checkoutId' = o.paymongo_checkout_id)
      ORDER BY o.created_at, o.id
      LIMIT ${BATCH}`;
    if (old.length === 0) break;
    const expireBatch = async (tx: Prisma.TransactionClient) => {
      const orders = await tx.order.updateManyAndReturn({
        where: { id: { in: old.map((o) => o.id) }, status: "PENDING" },
        data: { status: "CANCELLED", cancelledAt: now },
        select: { id: true },
      });
      await tx.merchantOrder.updateMany({
        where: { orderId: { in: orders.map((o) => o.id) } },
        data: { status: "CANCELLED" },
      });
      return orders.length;
    };
    // Longer than a payment may hold an order (15 s), so one slow payment does not undo the batch (L3).
    cancelled += await prisma.$transaction(expireBatch, { timeout: 30_000 });
    if (old.length < BATCH) break;
  }
  console.info(JSON.stringify({ event: "orders.expired", cancelled }));
  return cancelled;
}
