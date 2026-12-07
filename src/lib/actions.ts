"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { APIError } from "better-auth/api";
import { db } from "@/db";
import { affiliates, commissions, orderItems, orders, products } from "@/db/schema";
import { auth } from "./auth";
import { requireAdmin, requireUser } from "./session";
import { CART_COOKIE, readCart, writeCart } from "./cart";
import { getProductsByIds } from "./products";
import { parseId } from "./format";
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

function authErrorMessage(err: unknown, fallback: string) {
  if (err instanceof APIError) return err.body?.message ?? err.message ?? fallback;
  throw err;
}

// ---------------------------------------------------------------- auth (Better Auth)

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (name.length < 2) return { error: "Please enter your name." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  try {
    await auth.api.signUpEmail({ body: { name, email, password }, headers: await headers() });
  } catch (err) {
    return { error: authErrorMessage(err, "Could not create your account.") };
  }
  redirect(safeNext(formData.get("next")));
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
  } catch (err) {
    authErrorMessage(err, "");
    return { error: "Incorrect email or password." };
  }
  redirect(safeNext(formData.get("next")));
}

export async function logoutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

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

// ---------------------------------------------------------------- checkout

class CheckoutError extends Error {}

export async function checkoutAction() {
  const user = await requireUser("/cart");
  const lines = await readCart();
  if (lines.length === 0) redirect("/cart");

  const cookieStore = await cookies();
  const refCode = cookieStore.get(AFFILIATE_RULES.cookieName)?.value;
  const referrer = refCode ? await getActiveAffiliateByCode(refCode) : undefined;
  // Self-referrals never earn a commission.
  const affiliate = referrer && referrer.userId !== user.id ? referrer : undefined;

  let orderId: number;
  try {
    orderId = await db.transaction(async (tx) => {
      const found = await tx
        .select()
        .from(products)
        .where(
          inArray(
            products.id,
            lines.map((l) => l.productId),
          ),
        );
      const byId = new Map(found.map((p) => [p.id, p]));
      const items = lines.map((l) => {
        const p = byId.get(l.productId);
        if (!p) throw new CheckoutError("A product in your cart is no longer available.");
        if (p.stock < l.qty) throw new CheckoutError(`Only ${p.stock} left of ${p.name}.`);
        return { productId: p.id, name: p.name, unitPriceCents: p.priceCents, qty: l.qty, commissionBps: p.commissionBps };
      });
      const totalCents = items.reduce((s, i) => s + i.unitPriceCents * i.qty, 0);

      const [order] = await tx
        .insert(orders)
        .values({ userId: user.id, affiliateId: affiliate?.id ?? null, totalCents })
        .returning({ id: orders.id });

      await tx.insert(orderItems).values(items.map((i) => ({ ...i, orderId: order.id })));

      for (const i of items) {
        const updated = await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${i.qty}` })
          .where(and(eq(products.id, i.productId), gte(products.stock, i.qty)))
          .returning({ id: products.id });
        if (updated.length !== 1) throw new CheckoutError(`${i.name} just sold out.`);
      }

      if (affiliate) {
        const amountCents = calculateCommission(items);
        if (amountCents > 0) {
          await tx.insert(commissions).values({ affiliateId: affiliate.id, orderId: order.id, amountCents });
        }
      }
      return order.id;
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
  if (!(await getAffiliateByUserId(user.id))) {
    // Deliberately no "referred by" field: joining never credits anyone.
    await db
      .insert(affiliates)
      .values({ userId: user.id, code: await generateAffiliateCode() })
      .onConflictDoNothing({ target: affiliates.userId });
  }
  redirect("/affiliate/dashboard");
}

// ---------------------------------------------------------------- admin

export async function approveCommissionAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  await db
    .update(commissions)
    .set({ status: "approved" })
    .where(
      and(
        eq(commissions.id, id),
        eq(commissions.status, "pending"),
        inArray(commissions.orderId, db.select({ id: orders.id }).from(orders).where(eq(orders.status, "paid"))),
      ),
    );
  revalidatePath("/admin");
}

export async function markCommissionPaidAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  await db
    .update(commissions)
    .set({ status: "paid" })
    .where(and(eq(commissions.id, id), eq(commissions.status, "approved")));
  revalidatePath("/admin");
}

export async function refundOrderAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(orders)
      .set({ status: "refunded" })
      .where(and(eq(orders.id, id), eq(orders.status, "paid")))
      .returning({ id: orders.id });
    if (changed.length !== 1) return;

    // Put the stock back.
    await tx.execute(sql`
      UPDATE ${products} p SET stock = p.stock + oi.qty
        FROM (SELECT product_id, SUM(qty)::int AS qty FROM ${orderItems} WHERE order_id = ${id} GROUP BY product_id) oi
       WHERE p.id = oi.product_id`);

    // A refunded sale is not a sale: void any commission not yet paid out.
    await tx
      .update(commissions)
      .set({ status: "void" })
      .where(and(eq(commissions.orderId, id), inArray(commissions.status, ["pending", "approved"])));
  });
  revalidatePath("/admin");
}

export async function setAffiliateStatusAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  const status = formData.get("status");
  if (!id || (status !== "active" && status !== "suspended")) return;
  await db.update(affiliates).set({ status }).where(eq(affiliates.id, id));
  revalidatePath("/admin");
}
