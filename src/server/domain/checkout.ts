import type { Cart, CartProduct } from "./cart";

/** An order not paid this long after it was placed is cancelled (TS-12b, Product Owner decision Dec 25). */
export const UNPAID_ORDER_HOURS = 24;

// ---------------------------------------------------------------- order number (docs/04 3.3)

/** Today's date in the Philippines as YYYYMMDD, for order numbers. */
export function orderDatePart(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now).replaceAll("-", "");
}

/** `JCB-20261218-` : every order number of that day starts with this. */
export const orderNumberPrefix = (datePart: string) => `JCB-${datePart}-`;

/** A whole order number: JCB-20261218-0001 (4 counter digits, 5 past 9999). For validating input. */
export const ORDER_NUMBER_PATTERN = /^JCB-\d{8}-\d{4,5}$/;

/**
 * The next order number of the day after `last` (the highest one so far, or null for the first):
 * JCB-20261218-0001, -0002, … The counter has 4 digits; it keeps counting past 9999 (5 digits).
 */
export function nextOrderNumber(datePart: string, last: string | null): string {
  const prefix = orderNumberPrefix(datePart);
  const n = last?.startsWith(prefix) ? Number(last.slice(prefix.length)) : 0;
  const next = Number.isInteger(n) && n >= 0 ? n + 1 : 1;
  return `${prefix}${String(next).padStart(4, "0")}`;
}

// ---------------------------------------------------------------- checkout rules (US-14)

/** What stops a checkout, or null when the cart can be ordered. */
export type CheckoutProblem = "empty" | "out-of-stock" | "own-products";

export const CHECKOUT_PROBLEM_MESSAGE: Record<CheckoutProblem, string> = {
  empty: "Your cart is empty.",
  "out-of-stock": "Some items in your cart are out of stock. Remove them from your cart first.",
  "own-products": "You cannot buy products from your own store. Remove them from your cart first.",
};

/**
 * Checks the cart before an order is made: it must hold something, no item may be out of stock,
 * and a merchant cannot buy their own products (BR-03). `ownMerchantId` is the buyer's merchant
 * profile id, or null.
 */
export function checkoutProblem<P extends CartProduct>(
  cart: Cart<P>,
  ownMerchantId: string | null,
): CheckoutProblem | null {
  if (cart.groups.length === 0) return "empty";
  if (ownMerchantId && cart.groups.some((g) => g.merchantId === ownMerchantId)) return "own-products";
  if (cart.groups.some((g) => g.items.some((i) => i.qty === 0))) return "out-of-stock";
  return null;
}

export type OrderItemDraft = {
  productId: string;
  productName: string;
  unitPriceCentavos: number;
  quantity: number;
  lineTotalCentavos: number;
};
export type MerchantOrderDraft = { merchantId: string; subtotalCentavos: number; items: OrderItemDraft[] };
export type OrderDraft = { totalCentavos: number; merchantOrders: MerchantOrderDraft[] };

/**
 * The order to save (FR-ORD-03): one merchant order per merchant, with the name, price and quantity
 * of each item as they are now (prices from the database, FR-ORD-08). Call only when
 * {@link checkoutProblem} is null.
 */
export function orderDraft<P extends CartProduct & { name: string }>(cart: Cart<P>): OrderDraft {
  return {
    totalCentavos: cart.totalCentavos,
    merchantOrders: cart.groups.map((g) => ({
      merchantId: g.merchantId,
      subtotalCentavos: g.subtotalCentavos,
      items: g.items.map((i) => ({
        productId: i.product.id,
        productName: i.product.name,
        unitPriceCentavos: i.product.priceCentavos,
        quantity: i.qty,
        lineTotalCentavos: i.lineTotalCentavos,
      })),
    })),
  };
}
