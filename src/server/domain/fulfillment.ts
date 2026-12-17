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
