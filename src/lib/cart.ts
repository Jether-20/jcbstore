import "server-only";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { parseId } from "./format";
import { getProductsByIds, visibleProduct, type Product } from "./products";
import { getCurrentUser, getVerifiedUser } from "@/server/auth/session";
import { MAX_QUANTITY_PER_PRODUCT as MAX_QTY, maxQuantity } from "@/server/domain/cart-quantity";
import { buildCart, MAX_CART_LINES, mergeGuestCart, type Cart, type CartLine } from "@/server/domain/cart";

export type { CartLine } from "@/server/domain/cart";

/**
 * Where a cart lives (docs/04 3.3, US-13): a logged-in user's cart is in `CartItem` rows; a guest's
 * cart is in this cookie. Both hold product ids and quantities only. On login or
 * registration the guest cart moves into the account cart (US-19, `moveGuestCartToAccount`).
 */
export const CART_COOKIE = "jcb_cart";

/** The cart owner: a user id, or null for a guest. */
type Owner = string | null;

// ---------------------------------------------------------------- guest cookie

async function readCookieCart(): Promise<CartLine[]> {
  const raw = (await cookies()).get(CART_COOKIE)?.value;
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const lines: CartLine[] = [];
    for (const l of parsed) {
      const productId = parseId(l?.productId);
      if (!productId || seen.has(productId) || !Number.isInteger(l?.qty) || l.qty <= 0) continue;
      seen.add(productId);
      lines.push({ productId, qty: Math.min(l.qty, MAX_QTY) });
    }
    return lines.slice(0, MAX_CART_LINES);
  } catch {
    return [];
  }
}

async function writeCookieCart(lines: CartLine[]) {
  (await cookies()).set(CART_COOKIE, JSON.stringify(lines), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

// ---------------------------------------------------------------- store

async function readLines(owner: Owner): Promise<CartLine[]> {
  if (!owner) return readCookieCart();
  const rows = await prisma.cartItem.findMany({
    where: { userId: owner },
    select: { productId: true, quantity: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map((r) => ({ productId: r.productId, qty: r.quantity }));
}

/**
 * Sets one product's quantity in the owner's cart; 0 removes it. The caller has already lowered `qty`
 * to the stock and the limit of 10. Call only from a Server Action or Route Handler (the guest cart
 * writes a cookie).
 */
async function writeLine(owner: Owner, productId: string, qty: number) {
  if (owner) {
    if (qty === 0) await prisma.cartItem.deleteMany({ where: { userId: owner, productId } });
    else
      await prisma.cartItem.upsert({
        where: { userId_productId: { userId: owner, productId } },
        create: { userId: owner, productId, quantity: qty },
        update: { quantity: qty },
      });
    return;
  }
  const lines = await readCookieCart();
  const line = lines.find((l) => l.productId === productId);
  if (line) line.qty = qty;
  else lines.push({ productId, qty });
  await writeCookieCart(lines.filter((l) => l.qty > 0));
}

/**
 * The cart of the visitor making this request, for Server Actions. The user is read from the database
 * (not the session cookie cache), so a cart is never written after a logout elsewhere.
 */
export async function getCartStore() {
  const owner = (await getVerifiedUser())?.id ?? null;
  return {
    lines: () => readLines(owner),
    set: (productId: string, qty: number) => writeLine(owner, productId, qty),
  };
}

/**
 * Moves the guest cart cookie into the account cart, then clears the cookie (US-19). Call only from
 * a Server Action, right after the user logged in or registered. The rules are in `mergeGuestCart`.
 * If the database write fails, the error is thrown and the cookie is kept, so the next login retries.
 */
export async function moveGuestCartToAccount(userId: string) {
  const guest = await readCookieCart();
  if (guest.length > 0) {
    const stock = await prisma.product.findMany({
      where: { id: { in: guest.map((l) => l.productId) }, ...visibleProduct },
      select: { id: true, stock: true },
    });
    const writes = mergeGuestCart(await readLines(userId), guest, new Map(stock.map((p) => [p.id, p.stock])));
    if (writes.length > 0) {
      await prisma.$transaction(
        writes.map(({ productId, qty }) =>
          prisma.cartItem.upsert({
            where: { userId_productId: { userId, productId } },
            create: { userId, productId, quantity: qty },
            update: { quantity: qty },
          }),
        ),
      );
    }
  }
  (await cookies()).delete(CART_COOKIE);
}

// ---------------------------------------------------------------- read for pages

/** The visitor's cart with database prices and stock, grouped by merchant (cart page). */
export async function getCart(): Promise<Cart<Product>> {
  const owner = (await getVerifiedUser())?.id ?? null;
  const lines = await readLines(owner);
  return buildCart(lines, await getProductsByIds(lines.map((l) => l.productId)));
}

/** Units in the cart that can be bought now (header badge). Uses the session cookie cache: display only. */
export async function getCartCount(): Promise<number> {
  const owner = (await getCurrentUser())?.id ?? null;
  const lines = await readLines(owner);
  if (lines.length === 0) return 0;
  const stock = new Map(
    (
      await prisma.product.findMany({
        where: { id: { in: lines.map((l) => l.productId) }, ...visibleProduct },
        select: { id: true, stock: true },
      })
    ).map((p) => [p.id, p.stock]),
  );
  return lines.reduce((sum, l) => sum + Math.min(l.qty, maxQuantity(stock.get(l.productId) ?? 0)), 0);
}
