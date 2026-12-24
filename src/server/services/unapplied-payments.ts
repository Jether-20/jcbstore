import "server-only";
import { prisma } from "@/lib/db";
import { isSimulatedCheckoutId } from "@/server/payments/simulated";
import { isGcashReferenceUsed } from "@/server/services/gcash-references";
import { isRefundReferenceTaken } from "@/server/services/admin-orders";

/**
 * Payments the shop received but could not apply (US-41, FR-ORD-11), still to be returned, oldest
 * first, for the admin orders page. Admin only: callers check requireAdmin.
 */
export async function listOpenUnappliedPayments() {
  const payments = await prisma.unappliedPayment.findMany({
    where: { refundedAt: null },
    orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
    take: 50,
    select: {
      id: true,
      amountCentavos: true,
      receivedAt: true,
      order: { select: { orderNumber: true, paymongoCheckoutId: true } },
    },
  });
  return payments.map(({ order, ...payment }) => ({
    ...payment,
    orderNumber: order.orderNumber,
    simulated: isSimulatedCheckoutId(order.paymongoCheckoutId ?? ""),
  }));
}

export function countOpenUnappliedPayments() {
  return prisma.unappliedPayment.count({ where: { refundedAt: null } });
}

export type UnappliedRefundResult =
  | { ok: true; orderNumber: string; amountCentavos: number }
  | { ok: false; reason: "NOT_FOUND" | "ALREADY_REFUNDED" | "DUPLICATE_REFERENCE" };

/**
 * Read-only check the "Record refund" dialog runs when it opens, before the admin sends money.
 * `simulated`: this payment came from the simulated GCash page, so there is no money to send.
 */
export async function checkUnappliedRefund(
  id: string,
): Promise<
  { ok: true; amountCentavos: number; simulated: boolean } | { ok: false; reason: "NOT_FOUND" | "ALREADY_REFUNDED" }
> {
  const payment = await prisma.unappliedPayment.findUnique({
    where: { id },
    select: { amountCentavos: true, refundedAt: true, order: { select: { paymongoCheckoutId: true } } },
  });
  if (!payment) return { ok: false, reason: "NOT_FOUND" };
  if (payment.refundedAt) return { ok: false, reason: "ALREADY_REFUNDED" };
  return {
    ok: true,
    amountCentavos: payment.amountCentavos,
    simulated: isSimulatedCheckoutId(payment.order.paymongoCheckoutId ?? ""),
  };
}

class Refused extends Error {
  constructor(readonly reason: "NOT_FOUND" | "ALREADY_REFUNDED" | "DUPLICATE_REFERENCE") {
    super(reason);
  }
}

/**
 * The admin records that a payment was returned in GCash (US-41), in one transaction: lock the
 * payment row and refuse if it is gone or already returned (two admins wait for each other; the
 * second is refused), refuse a reference already saved on a payout, an order refund or another
 * returned payment, then save the date, the admin and the reference (unique). The order is not
 * changed: it was cancelled when the payment could not be applied, or is paid by another payment.
 */
export async function recordUnappliedRefund(
  id: string,
  refund: { adminId: string; reference: string },
  now = new Date(),
): Promise<UnappliedRefundResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const [payment] = await tx.$queryRaw<
        { amount_centavos: number; refunded_at: Date | null; order_number: string }[]
      >`
        SELECT p.amount_centavos, p.refunded_at, o.order_number
        FROM unapplied_payments p JOIN orders o ON o.id = p.order_id
        WHERE p.id = ${id}::uuid FOR UPDATE OF p`;
      if (!payment) throw new Refused("NOT_FOUND");
      if (payment.refunded_at) throw new Refused("ALREADY_REFUNDED");
      if (await isGcashReferenceUsed(tx, refund.reference)) throw new Refused("DUPLICATE_REFERENCE");
      await tx.unappliedPayment.update({
        where: { id },
        data: { refundedAt: now, refundedById: refund.adminId, refundReference: refund.reference },
      });
      return { ok: true as const, orderNumber: payment.order_number, amountCentavos: payment.amount_centavos };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    if (isRefundReferenceTaken(err)) return { ok: false, reason: "DUPLICATE_REFERENCE" };
    throw err;
  }
}
