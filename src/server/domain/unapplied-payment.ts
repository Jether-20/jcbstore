import { formatDateTime } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";

export type UnappliedReason = "STOCK_OUT" | "NOT_ON_SALE" | "WRONG_AMOUNT" | "ORDER_CLOSED";

/** Why a payment could not be applied, for the buyer (US-41 security review L1): never names a product. */
const WHY: Record<UnappliedReason, string> = {
  STOCK_OUT: "an item ran out of stock",
  NOT_ON_SALE: "an item is no longer available",
  WRONG_AMOUNT: "the amount paid did not match the order total",
  ORDER_CLOSED: "the order was no longer waiting for payment",
};

/** What the buyer is told about one payment the shop received but could not apply (US-41). */
export function unappliedPaymentNotice(payment: {
  amountCentavos: number;
  reason: UnappliedReason;
  refundedAt: Date | null;
}): string {
  const amount = formatPeso(payment.amountCentavos);
  return payment.refundedAt
    ? `Your payment of ${amount} could not be applied (${WHY[payment.reason]}). It was returned to your GCash on ${formatDateTime(payment.refundedAt)}.`
    : `We received your payment of ${amount} but could not apply it: ${WHY[payment.reason]}. Nothing was sold for it. An admin will return ${amount} to your GCash; you do not need to do anything.`;
}
