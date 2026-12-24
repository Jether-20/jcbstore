import "server-only";
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * One GCash transfer is one payout, one order refund or one returned payment, never two (US-43 and
 * US-41 security reviews). Run in the saving transaction, after its row locks. The lock on the
 * reference is held until that transaction ends, so two admins saving the same reference in different
 * tables wait for each other and the second sees the first; each table also has its own unique index.
 */
export async function isGcashReferenceUsed(tx: Tx, reference: string): Promise<boolean> {
  // $executeRaw: the function returns void, which $queryRaw cannot read.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${reference}, 0))`;
  const [payout, order, payment] = await Promise.all([
    tx.payout.findFirst({ where: { reference }, select: { id: true } }),
    tx.order.findFirst({ where: { refundReference: reference }, select: { id: true } }),
    tx.unappliedPayment.findFirst({ where: { refundReference: reference }, select: { id: true } }),
  ]);
  return payout !== null || order !== null || payment !== null;
}
