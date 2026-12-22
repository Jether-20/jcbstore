import "server-only";
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * One GCash transfer is one payout, one order refund or one returned payment, never two (US-43 and
 * US-41 security reviews). Each table has its own unique index for races within it; this check, run
 * in the saving transaction, covers the other tables.
 */
export async function isGcashReferenceUsed(tx: Tx, reference: string): Promise<boolean> {
  const [payout, order, payment] = await Promise.all([
    tx.payout.findFirst({ where: { reference }, select: { id: true } }),
    tx.order.findFirst({ where: { refundReference: reference }, select: { id: true } }),
    tx.unappliedPayment.findFirst({ where: { refundReference: reference }, select: { id: true } }),
  ]);
  return payout !== null || order !== null || payment !== null;
}
