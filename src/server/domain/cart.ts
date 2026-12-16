import { maxQuantity } from "./cart-quantity";

/** Most different products one cart may hold, so the guest cart cookie stays under the 4 KB limit (US-13). */
export const MAX_CART_LINES = 30;

/** What a cart stores: product ids and quantities only. Prices and stock always come from the database. */
export type CartLine = { productId: string; qty: number };

/** The product fields the cart needs (a visible product, read on the server). */
export type CartProduct = {
  id: string;
  priceCentavos: number;
  stock: number;
  merchantId: string;
  merchant: { storeName: string };
};

export type CartEntry<P extends CartProduct> = {
  product: P;
  /** Units counted: the stored quantity, lowered to the stock and the limit of 10. 0 when out of stock. */
  qty: number;
  lineTotalCentavos: number;
  /** The stored quantity was more than can be bought now (stock dropped). */
  lowered: boolean;
};

export type MerchantGroup<P extends CartProduct> = {
  merchantId: string;
  storeName: string;
  items: CartEntry<P>[];
  subtotalCentavos: number;
};

export type Cart<P extends CartProduct> = {
  groups: MerchantGroup<P>[];
  totalCentavos: number;
  /** Units that will be bought: out-of-stock items count 0. */
  count: number;
  /** Lines whose product is gone (deactivated, merchant not approved, or deleted). */
  missing: number;
};

/**
 * The cart as the shopper sees it (FR-CART-01–04): items grouped by merchant in the order the first
 * item of each merchant was added, with a subtotal per merchant and a grand total. Totals use only
 * the database prices, and quantities are lowered to what can be bought now. Out-of-stock items stay
 * listed (so they can be removed) but count for nothing.
 */
export function buildCart<P extends CartProduct>(lines: CartLine[], products: P[]): Cart<P> {
  const byId = new Map(products.map((p) => [p.id, p]));
  const groups = new Map<string, MerchantGroup<P>>();
  let missing = 0;

  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) {
      missing++;
      continue;
    }
    const qty = Math.min(line.qty, maxQuantity(product.stock));
    const entry: CartEntry<P> = {
      product,
      qty,
      lineTotalCentavos: product.priceCentavos * qty,
      lowered: qty < line.qty && product.stock > 0,
    };
    let group = groups.get(product.merchantId);
    if (!group) {
      group = { merchantId: product.merchantId, storeName: product.merchant.storeName, items: [], subtotalCentavos: 0 };
      groups.set(product.merchantId, group);
    }
    group.items.push(entry);
    group.subtotalCentavos += entry.lineTotalCentavos;
  }

  const list = [...groups.values()];
  return {
    groups: list,
    totalCentavos: list.reduce((sum, g) => sum + g.subtotalCentavos, 0),
    count: list.reduce((sum, g) => sum + g.items.reduce((s, i) => s + i.qty, 0), 0),
    missing,
  };
}

/**
 * The quantity to store when the shopper sets a new one in the cart (FR-CART-03): a whole number,
 * never above the stock or 10. 0 means remove. Anything that is not a whole number is null (ignored).
 */
export function quantityToSet(requested: unknown, stock: number): number | null {
  const n = typeof requested === "string" && requested.trim() !== "" ? Number(requested) : requested;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) return null;
  return Math.min(n, maxQuantity(stock));
}

/**
 * The account lines to write when a guest cart moves to the account on login (US-19, FR-CART-05).
 * A product in both carts gets both quantities added, never above its stock or 10. Guest products that
 * are hidden or out of stock are skipped. New products are added only while the account cart has
 * fewer than {@link MAX_CART_LINES} products; the rest are dropped. Account lines are never lowered.
 */
export function mergeGuestCart(account: CartLine[], guest: CartLine[], stockById: Map<string, number>): CartLine[] {
  const current = new Map(account.map((l) => [l.productId, l.qty]));
  let lineCount = current.size;
  const writes: CartLine[] = [];

  for (const line of guest) {
    const max = maxQuantity(stockById.get(line.productId) ?? 0);
    if (max === 0) continue;
    const had = current.get(line.productId);
    if (had === undefined) {
      if (lineCount >= MAX_CART_LINES) continue;
      lineCount++;
    }
    const qty = Math.min((had ?? 0) + line.qty, max);
    if (qty <= (had ?? 0)) continue;
    current.set(line.productId, qty);
    writes.push({ productId: line.productId, qty });
  }
  return writes;
}
