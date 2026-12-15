import "server-only";
import { cookies } from "next/headers";
import { parseId } from "./format";
import { getProductsByIds, type Product } from "./products";
import { MAX_QUANTITY_PER_PRODUCT as MAX_QTY } from "@/server/domain/cart-quantity";

export const CART_COOKIE = "jcb_cart";

/** The cookie only stores product ids and quantities. Prices always come from the database. */
export type CartLine = { productId: string; qty: number };
export type CartItem = { product: Product; qty: number; lineTotal: number };

export async function readCart(): Promise<CartLine[]> {
  const raw = (await cookies()).get(CART_COOKIE)?.value;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l): l is CartLine => parseId(l?.productId) !== null && Number.isInteger(l?.qty) && l.qty > 0)
      .map((l) => ({ productId: l.productId, qty: Math.min(l.qty, MAX_QTY) }));
  } catch {
    return [];
  }
}

/** Call only from a Server Action or Route Handler. */
export async function writeCart(lines: CartLine[]) {
  const clean = lines.filter((l) => l.qty > 0).map((l) => ({ productId: l.productId, qty: Math.min(l.qty, MAX_QTY) }));
  (await cookies()).set(CART_COOKIE, JSON.stringify(clean), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function getCartDetails(): Promise<{ items: CartItem[]; subtotal: number; count: number }> {
  const lines = await readCart();
  const products = new Map((await getProductsByIds(lines.map((l) => l.productId))).map((p) => [p.id, p]));
  const items: CartItem[] = [];
  for (const line of lines) {
    const product = products.get(line.productId);
    if (!product) continue;
    items.push({ product, qty: line.qty, lineTotal: product.priceCentavos * line.qty });
  }
  return {
    items,
    subtotal: items.reduce((s, i) => s + i.lineTotal, 0),
    count: items.reduce((s, i) => s + i.qty, 0),
  };
}

export async function getCartCount(): Promise<number> {
  return (await readCart()).reduce((s, l) => s + l.qty, 0);
}
