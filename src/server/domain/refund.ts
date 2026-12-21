// Refund rules (US-32, docs/04 Refunds): pure helpers shared by the refund service and the admin
// order page, so the dialog shows the same answer the transaction will give.

export type PayoutItemStatus = "PENDING" | "APPROVED" | "REVERSED" | "PAID";

/** One merchant earning or commission of an order, as far as a refund cares. */
export type RefundItem = { status: PayoutItemStatus; payoutId: string | null; amountCentavos: number };

/** Order numbers look like JCB-20261218-0001 (4 digits, 5 past 9999). */
export const ORDER_NUMBER_PATTERN = /^JCB-\d{8}-\d{4,5}$/;

/**
 * An item claimed by a payout that is not paid yet sits in a `REQUESTED` payout (marking paid sets
 * the payout and its items `PAID` together). A refund is refused while any such item exists, so the
 * payee is never paid the requested amount after the buyer got the money back (US-30 review).
 */
export const isInOpenPayout = (item: RefundItem) => item.payoutId !== null && item.status !== "PAID";

/**
 * What a refund of these items would do: whether an open payout request blocks it, how many items
 * become `REVERSED`, and the already `PAID` ones that stay (shown as a warning, BR-11).
 */
export function refundEffect(items: RefundItem[]) {
  const paid = items.filter((item) => item.status === "PAID");
  return {
    blocked: items.some(isInOpenPayout),
    reversed: items.filter((item) => item.status !== "PAID" && item.status !== "REVERSED").length,
    paidItems: paid.length,
    paidCentavos: paid.reduce((sum, item) => sum + item.amountCentavos, 0),
  };
}
