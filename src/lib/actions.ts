"use server";

import { revalidatePath } from "next/cache";
import { readCart, writeCart } from "./cart";
import { getProductsByIds } from "./products";
import { parseId } from "./format";

// ---------------------------------------------------------------- cart

export async function addToCartAction(formData: FormData) {
  const productId = parseId(formData.get("productId"));
  const qty = Math.max(1, Math.floor(Number(formData.get("qty")) || 1));
  if (!productId || (await getProductsByIds([productId])).length === 0) return;

  const cart = await readCart();
  const line = cart.find((l) => l.productId === productId);
  if (line) line.qty += qty;
  else cart.push({ productId, qty });
  await writeCart(cart);
  revalidatePath("/", "layout");
}

export async function updateCartItemAction(formData: FormData) {
  const productId = parseId(formData.get("productId"));
  const qty = Math.max(0, Math.floor(Number(formData.get("qty")) || 0));
  if (!productId) return;
  const cart = (await readCart()).map((l) => (l.productId === productId ? { ...l, qty } : l));
  await writeCart(cart);
  revalidatePath("/", "layout");
}
