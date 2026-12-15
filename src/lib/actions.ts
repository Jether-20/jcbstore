"use server";

import { revalidatePath } from "next/cache";
import { readCart, writeCart } from "./cart";
import { getProductsByIds } from "./products";
import { parseId } from "./format";
import { quantityAfterAdd } from "@/server/domain/cart-quantity";

// ---------------------------------------------------------------- cart

export type AddToCartResult = { ok: true; quantity: number } | { ok: false; message: string };

/**
 * Adds units of a visible product to the cart (US-12). Out-of-stock products cannot be added, and the
 * cart never holds more than the stock or 10 units of one product (FR-CAT-07, FR-CART-03).
 */
export async function addToCart(_prev: AddToCartResult | null, formData: FormData): Promise<AddToCartResult> {
  const productId = parseId(formData.get("productId"));
  const [product] = productId ? await getProductsByIds([productId]) : [];
  if (!product) return { ok: false, message: "This product is no longer available." };
  if (product.stock === 0) return { ok: false, message: "This product is out of stock." };

  const cart = await readCart();
  const line = cart.find((l) => l.productId === product.id);
  const current = line?.qty ?? 0;
  const quantity = quantityAfterAdd(current, formData.get("qty"), product.stock);
  if (quantity === current) {
    return { ok: false, message: `You already have the most you can add (${current}) in your cart.` };
  }
  if (line) line.qty = quantity;
  else cart.push({ productId: product.id, qty: quantity });
  await writeCart(cart);
  revalidatePath("/", "layout");
  return { ok: true, quantity };
}

/** Form action for the product card's "Add to cart" button: adds one unit. */
export async function addToCartAction(formData: FormData) {
  await addToCart(null, formData);
}

export async function updateCartItemAction(formData: FormData) {
  const productId = parseId(formData.get("productId"));
  const qty = Math.max(0, Math.floor(Number(formData.get("qty")) || 0));
  if (!productId) return;
  const cart = (await readCart()).map((l) => (l.productId === productId ? { ...l, qty } : l));
  await writeCart(cart);
  revalidatePath("/", "layout");
}
