/** Most units of one product a cart may hold (US-12, US-13). */
export const MAX_QUANTITY_PER_PRODUCT = 10;

/** Most units of a product a shopper can pick: its stock, at most 10. 0 when it is out of stock. */
export function maxQuantity(stock: number): number {
  return Math.max(0, Math.min(stock, MAX_QUANTITY_PER_PRODUCT));
}

/** Units asked for in a form (US-12): anything that is not a whole number of at least 1 counts as 1. */
export function requestedUnits(requested: unknown): number {
  const n = Number(requested);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** Units in the cart after adding the requested units to `current`; never above {@link maxQuantity}. */
export function quantityAfterAdd(current: number, requested: unknown, stock: number): number {
  return Math.min(current + requestedUnits(requested), maxQuantity(stock));
}
