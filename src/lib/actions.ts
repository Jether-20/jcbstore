"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { APIError } from "better-auth/api";
import { prisma } from "@/db";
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
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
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
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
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

  let orderId: string;
  try {
    orderId = await prisma.$transaction(async (tx) => {
      const found = await tx.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } } });
      const byId = new Map(found.map((p) => [p.id, p]));
      const items = lines.map((l) => {
        const p = byId.get(l.productId);
        if (!p) throw new CheckoutError("A product in your cart is no longer available.");
        if (p.stock < l.qty) throw new CheckoutError(`Only ${p.stock} left of ${p.name}.`);
        return {
          productId: p.id,
          name: p.name,
          unitPriceCents: p.priceCents,
          qty: l.qty,
          commissionBps: p.commissionBps,
        };
      });
      const totalCents = items.reduce((s, i) => s + i.unitPriceCents * i.qty, 0);

      const order = await tx.order.create({
        data: { userId: user.id, affiliateId: affiliate?.id ?? null, totalCents, items: { create: items } },
        select: { id: true },
      });

      for (const i of items) {
        // Only decrements when enough stock is left, so concurrent checkouts can't oversell.
        const updated = await tx.product.updateMany({
          where: { id: i.productId, stock: { gte: i.qty } },
          data: { stock: { decrement: i.qty } },
        });
        if (updated.count !== 1) throw new CheckoutError(`${i.name} just sold out.`);
      }

      if (affiliate) {
        const amountCents = calculateCommission(items);
        if (amountCents > 0) {
          await tx.commission.create({ data: { affiliateId: affiliate.id, orderId: order.id, amountCents } });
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
    await prisma.affiliate.createMany({
      data: [{ userId: user.id, code: await generateAffiliateCode() }],
      skipDuplicates: true,
    });
  }
  redirect("/affiliate/dashboard");
}

// ---------------------------------------------------------------- admin

export async function approveCommissionAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  await prisma.commission.updateMany({
    where: { id, status: "pending", order: { status: "paid" } },
    data: { status: "approved" },
  });
  revalidatePath("/admin");
}

export async function markCommissionPaidAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  await prisma.commission.updateMany({ where: { id, status: "approved" }, data: { status: "paid" } });
  revalidatePath("/admin");
}

export async function refundOrderAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  if (!id) return;
  await prisma.$transaction(async (tx) => {
    const changed = await tx.order.updateMany({ where: { id, status: "paid" }, data: { status: "refunded" } });
    if (changed.count !== 1) return;

    // Put the stock back.
    const lines = await tx.orderItem.groupBy({ by: ["productId"], where: { orderId: id }, _sum: { qty: true } });
    for (const line of lines) {
      await tx.product.update({ where: { id: line.productId }, data: { stock: { increment: line._sum.qty ?? 0 } } });
    }

    // A refunded sale is not a sale: void any commission not yet paid out.
    await tx.commission.updateMany({
      where: { orderId: id, status: { in: ["pending", "approved"] } },
      data: { status: "void" },
    });
  });
  revalidatePath("/admin");
}

export async function setAffiliateStatusAction(formData: FormData) {
  await requireAdmin();
  const id = parseId(formData.get("id"));
  const status = formData.get("status");
  if (!id || (status !== "active" && status !== "suspended")) return;
  await prisma.affiliate.updateMany({ where: { id }, data: { status } });
  revalidatePath("/admin");
}
