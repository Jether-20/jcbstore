// Refund rules (US-32, docs/04 Refunds): pure helpers shared by the refund service and the admin
// order page, so the dialog shows the same answer the transaction will give.

import { DAY_MS } from "@/server/domain/earnings";

export type PayoutItemStatus = "PENDING" | "APPROVED" | "REVERSED" | "PAID";

/** One merchant earning or commission of an order, as far as a refund cares. */
export type RefundItem = { status: PayoutItemStatus; payoutId: string | null; amountCentavos: number };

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
    /** An item is already approved or paid: its return window has passed (US-44), so no refund. */
    released: items.some((item) => item.status === "APPROVED" || item.status === "PAID"),
    reversed: items.filter((item) => item.status !== "PAID" && item.status !== "REVERSED").length,
    paidItems: paid.length,
    paidCentavos: paid.reduce((sum, item) => sum + item.amountCentavos, 0),
  };
}

/**
 * When an order's return window ends (US-44): `returnWindowDays` after its first delivered merchant
 * order. Null while nothing is delivered (a refund is allowed until then). The same moment makes its
 * items approvable (`returnWindowCutoff`); a refund also refuses an order with an approved or paid
 * item, so a refunded order never had one.
 */
export function returnWindowEnd(deliveredAts: (Date | null)[], returnWindowDays: number): Date | null {
  const times = deliveredAts.filter((d): d is Date => d !== null).map((d) => d.getTime());
  return times.length === 0 ? null : new Date(Math.min(...times) + returnWindowDays * DAY_MS);
}

/**
 * A full refund is refused once any merchant order of the order has been delivered for the whole
 * return window (US-44, BR-11). No exception: the admin cannot override it.
 */
export function isReturnWindowClosed(deliveredAts: (Date | null)[], returnWindowDays: number, now: Date): boolean {
  const end = returnWindowEnd(deliveredAts, returnWindowDays);
  return end !== null && end.getTime() <= now.getTime();
}
