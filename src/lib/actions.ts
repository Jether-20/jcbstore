"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, transaction } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { createSession, destroySession, requireAdmin, requireUser } from "./auth";
import { CART_COOKIE, readCart, writeCart } from "./cart";
import { getProductsByIds } from "./products";
import {
  AFFILIATE_RULES,
  calculateCommission,
  generateAffiliateCode,
  getActiveAffiliateByCode,
  getAffiliateByUserId,
} from "./affiliate";

export type FormState = { error?: string } | undefined;

/** Only allow redirects to local paths. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

// ---------------------------------------------------------------- auth

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (name.length < 2) return { error: "Please enter your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  const db = getDb();
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    return { error: "An account with that email already exists." };
  }
  const result = db
    .prepare("INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)")
    .run(email, name, hashPassword(password));
  await createSession(Number(result.lastInsertRowid));
  redirect(safeNext(formData.get("next")));
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const user = getDb().prepare("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
    | { id: number; password_hash: string }
    | undefined;
  if (!user || !verifyPassword(password, user.password_hash)) {
    return { error: "Incorrect email or password." };
  }
  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

// ---------------------------------------------------------------- cart

function parseId(value: FormDataEntryValue | null) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function addToCartAction(formData: FormData) {
  const productId = parseId(formData.get("productId"));
  const qty = Math.max(1, Number(formData.get("qty")) || 1);
  if (!productId || getProductsByIds([productId]).length === 0) return;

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

// ---------------------------------------------------------------- checkout

class CheckoutError extends Error {}

export async function checkoutAction() {
  const user = await requireUser("/cart");
  const lines = await readCart();
  if (lines.length === 0) redirect("/cart");

  const cookieStore = await cookies();
  const refCode = cookieStore.get(AFFILIATE_RULES.cookieName)?.value;
  const referrer = refCode ? getActiveAffiliateByCode(refCode) : undefined;
  // Self-referrals never earn a commission.
  const affiliate = referrer && referrer.user_id !== user.id ? referrer : undefined;

  let orderId: number;
  try {
    orderId = transaction((db) => {
      const products = new Map(getProductsByIds(lines.map((l) => l.productId)).map((p) => [p.id, p]));
      const items = lines.map((l) => {
        const p = products.get(l.productId);
        if (!p) throw new CheckoutError("A product in your cart is no longer available.");
        if (p.stock < l.qty) throw new CheckoutError(`Only ${p.stock} left of ${p.name}.`);
        return {
          product_id: p.id,
          name: p.name,
          unit_price_cents: p.price_cents,
          qty: l.qty,
          commission_bps: p.commission_bps,
        };
      });
      const total = items.reduce((s, i) => s + i.unit_price_cents * i.qty, 0);

      const order = db
        .prepare("INSERT INTO orders (user_id, affiliate_id, total_cents) VALUES (?, ?, ?)")
        .run(user.id, affiliate?.id ?? null, total);
      const id = Number(order.lastInsertRowid);

      const insertItem = db.prepare(
        "INSERT INTO order_items (order_id, product_id, name, unit_price_cents, qty, commission_bps) VALUES (?, ?, ?, ?, ?, ?)",
      );
      const decrement = db.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?");
      for (const i of items) {
        insertItem.run(id, i.product_id, i.name, i.unit_price_cents, i.qty, i.commission_bps);
        if (decrement.run(i.qty, i.product_id, i.qty).changes !== 1) {
          throw new CheckoutError(`${i.name} just sold out.`);
        }
      }

      if (affiliate) {
        const amount = calculateCommission(items);
        if (amount > 0) {
          db.prepare("INSERT INTO commissions (affiliate_id, order_id, amount_cents) VALUES (?, ?, ?)").run(
            affiliate.id,
            id,
            amount,
          );
        }
      }
      return id;
    });
  } catch (err) {
    if (err instanceof CheckoutError) redirect(`/cart?error=${encodeURIComponent(err.message)}`);
    throw err;
  }

  cookieStore.delete(CART_COOKIE);
  revalidatePath("/", "layout");
  redirect(`/orders/${orderId}?placed=1`);
}

// ---------------------------------------------------------------- affiliate program

export async function joinAffiliateAction() {
  const user = await requireUser("/affiliate");
  if (!getAffiliateByUserId(user.id)) {
    // Deliberately no "referred by" field: joining never credits anyone.
    getDb().prepare("INSERT INTO affiliates (user_id, code) VALUES (?, ?)").run(user.id, generateAffiliateCode());
  }
  redirect("/affiliate/dashboard");
}

// ---------------------------------------------------------------- admin

export async function approveCommissionAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  getDb()
    .prepare(
      `UPDATE commissions SET status = 'approved', updated_at = datetime('now')
        WHERE id = ? AND status = 'pending'
          AND order_id IN (SELECT id FROM orders WHERE status = 'paid')`,
    )
    .run(id);
  revalidatePath("/admin");
}

export async function markCommissionPaidAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  getDb()
    .prepare("UPDATE commissions SET status = 'paid', updated_at = datetime('now') WHERE id = ? AND status = 'approved'")
    .run(id);
  revalidatePath("/admin");
}

export async function refundOrderAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  transaction((db) => {
    const changed = db.prepare("UPDATE orders SET status = 'refunded' WHERE id = ? AND status = 'paid'").run(id).changes;
    if (changed !== 1) return;
    db.prepare(
      "UPDATE products SET stock = stock + (SELECT COALESCE(SUM(qty), 0) FROM order_items WHERE order_id = ? AND product_id = products.id) WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?)",
    ).run(id, id);
    // A refunded sale is not a sale: void any commission not yet paid out.
    db.prepare(
      "UPDATE commissions SET status = 'void', updated_at = datetime('now') WHERE order_id = ? AND status IN ('pending', 'approved')",
    ).run(id);
  });
  revalidatePath("/admin");
}

export async function setAffiliateStatusAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  const status = formData.get("status");
  if (!id || (status !== "active" && status !== "suspended")) return;
  getDb().prepare("UPDATE affiliates SET status = ? WHERE id = ?").run(status, id);
  revalidatePath("/admin");
}
