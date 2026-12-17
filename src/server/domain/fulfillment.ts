// Merchant order fulfillment (US-27, docs/04 4.5). Pure rules: no database.

export type MerchantOrderStatus = "AWAITING_PAYMENT" | "TO_SHIP" | "SHIPPED" | "DELIVERED" | "REFUNDED" | "CANCELLED";

/** The tabs of /merchant/orders. Unpaid and cancelled merchant orders are not the merchant's work. */
export const ORDER_TABS = ["TO_SHIP", "SHIPPED", "DELIVERED", "REFUNDED"] as const;
export type OrderTab = (typeof ORDER_TABS)[number];

/** "?status=shipped" → SHIPPED; anything else → TO_SHIP. */
export function parseOrderTab(value: unknown): OrderTab {
  const upper = typeof value === "string" ? value.toUpperCase() : "";
  return (ORDER_TABS as readonly string[]).includes(upper) ? (upper as OrderTab) : "TO_SHIP";
}

/** Status only moves forward, one step at a time: TO_SHIP → SHIPPED → DELIVERED. */
export function nextStatus(status: string): "SHIPPED" | "DELIVERED" | null {
  if (status === "TO_SHIP") return "SHIPPED";
  if (status === "SHIPPED") return "DELIVERED";
  return null;
}

/**
 * A shipped order can be marked delivered only this long after it was shipped (US-27 security
 * review): delivery starts the return window, so a merchant cannot start it the moment an order is paid.
 */
export const MIN_HOURS_SHIPPED_TO_DELIVERED = 24;

/** When a shipped order can first be marked delivered. */
export function deliverableFrom(shippedAt: Date): Date {
  return new Date(shippedAt.getTime() + MIN_HOURS_SHIPPED_TO_DELIVERED * 60 * 60 * 1000);
}

/** For a shipped order still inside the 24 hours: when it can be marked delivered. Otherwise null. */
export function deliveredNotBefore(status: string, shippedAt: Date | null, now = new Date()): Date | null {
  if (status !== "SHIPPED" || !shippedAt) return null;
  const from = deliverableFrom(shippedAt);
  return from > now ? from : null;
}
