"use server";

import { revalidatePath } from "next/cache";
import { getCartStore } from "./cart";
import { getProductsByIds } from "./products";
import { parseId } from "./format";
import { quantityAfterAdd, requestedUnits } from "@/server/domain/cart-quantity";
import { MAX_CART_LINES, quantityToSet } from "@/server/domain/cart";

// ---------------------------------------------------------------- cart

/** `capped`: fewer units were added than asked for, because of the stock or the limit of 10. */
export type AddToCartResult = { ok: true; quantity: number; capped: boolean } | { ok: false; message: string };

const FULL_CART = `Your cart can hold up to ${MAX_CART_LINES} different products.`;

/**
 * Adds units of a visible product to the cart (US-12, US-13). Out-of-stock products cannot be added,
 * and the cart never holds more than the stock or 10 units of one product (FR-CAT-07, FR-CART-03).
 */
export async function addToCart(_prev: AddToCartResult | null, formData: FormData): Promise<AddToCartResult> {
  const productId = parseId(formData.get("productId"));
  const [product] = productId ? await getProductsByIds([productId]) : [];
  if (!product) return { ok: false, message: "This product is no longer available." };
  if (product.stock === 0) return { ok: false, message: "This product is out of stock." };

  const cart = await getCartStore();
  const lines = await cart.lines();
  const current = lines.find((l) => l.productId === product.id)?.qty ?? 0;
  if (current === 0 && lines.length >= MAX_CART_LINES) return { ok: false, message: FULL_CART };
  const quantity = quantityAfterAdd(current, formData.get("qty"), product.stock);
  if (quantity === current) {
    return { ok: false, message: `You already have the most you can add (${current}) in your cart.` };
  }
  await cart.set(product.id, quantity);
  revalidatePath("/", "layout");
  if (quantity < current) {
    // The stock dropped below what the cart held: the line is lowered, nothing is added.
    return { ok: false, message: `Only ${product.stock} left in stock. Your cart now has ${quantity}.` };
  }
  return { ok: true, quantity, capped: quantity - current < requestedUnits(formData.get("qty")) };
}

/** Form action for the product card's "Add to cart" button: adds one unit. */
export async function addToCartAction(formData: FormData) {
  await addToCart(null, formData);
}

/** `quantity` is what the cart now holds; `capped` when it is less than asked for (stock or limit of 10). */
export type UpdateCartResult = { ok: true; quantity: number; capped: boolean } | { ok: false; message: string };

/**
 * Sets the quantity of a product already in the cart (FR-CART-03); 0 removes it. The quantity is
 * lowered to the stock and 10. A product that is gone or out of stock can only be removed.
 */
export async function updateCartQuantity(productIdInput: unknown, qtyInput: unknown): Promise<UpdateCartResult> {
  const productId = parseId(productIdInput);
  if (!productId) return { ok: false, message: "This product is not in your cart." };
  const cart = await getCartStore();
  if (!(await cart.lines()).some((l) => l.productId === productId)) {
    return { ok: false, message: "This product is not in your cart." };
  }

  const [product] = await getProductsByIds([productId]);
  // A hidden or deleted product counts as out of stock: it can only be removed.
  const quantity = quantityToSet(qtyInput, product?.stock ?? 0);
  if (quantity === null) return { ok: false, message: "Enter a whole number." };
  if (quantity === 0 && Number(qtyInput) > 0) {
    return { ok: false, message: product ? "This product is out of stock." : "This product is no longer available." };
  }

  await cart.set(productId, quantity);
  revalidatePath("/", "layout");
  return { ok: true, quantity, capped: quantity < Number(qtyInput) };
}

/** Removes a product from the cart. */
export async function removeFromCart(productId: unknown): Promise<UpdateCartResult> {
  return updateCartQuantity(productId, 0);
}
