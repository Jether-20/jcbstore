"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCart } from "@/lib/cart";
import { formFields } from "@/lib/validation/form-data";
import { checkoutSchema, type CheckoutField } from "@/lib/validation/checkout";
import { requireUser } from "@/server/auth/session";
import { CHECKOUT_PROBLEM_MESSAGE, checkoutProblem, orderDraft } from "@/server/domain/checkout";
import { createPendingOrder } from "@/server/services/orders";
import { startPayment } from "@/server/services/payments";
import { referringAffiliateId } from "@/server/services/referrals";
import { REF_COOKIE } from "@/server/domain/referral";

export type CheckoutValues = Record<CheckoutField, string>;

export type CheckoutState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<CheckoutField, string>>;
      /** Shown above the button. */
      formError?: string;
      /** Typed values, so the form keeps them after an error. */
      values?: CheckoutValues;
    }
  | undefined;

const PAGE = "/checkout";
const FIELDS: CheckoutField[] = ["shippingName", "shippingAddress", "shippingPhone"];
const SAVE_FAILED = "Could not place your order. Please try again.";
const PAYMENT_FAILED = "Could not open the GCash payment. Please try again.";
const CART_CHANGED = "Your cart changed since you opened this page. Check the new total, then place your order.";

/**
 * Places an order and opens the GCash payment (US-14, US-15, FR-ORD-01–04, 08). The cart, prices and
 * stock are read again on the server; the form only sends shipping details and the total the customer
 * saw. The order is `PENDING` until a verified payment event confirms it (US-16); the cart is kept
 * until then.
 */
export async function placeOrderAction(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const user = await requireUser(PAGE);
  const values = Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as CheckoutValues;

  const parsed = checkoutSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<CheckoutField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as CheckoutField;
      // An unknown field, or a bad total, only happens when the form was tampered with.
      if (issue.code === "unrecognized_keys" || !FIELDS.includes(field)) return { formError: SAVE_FAILED, values };
      fieldErrors[field] ??= issue.message;
    }
    return { fieldErrors, values };
  }
  const { expectedTotal, ...shipping } = parsed.data;

  const [cart, merchant] = await Promise.all([
    getCart(),
    prisma.merchantProfile.findUnique({ where: { userId: user.id }, select: { id: true } }),
  ]);
  const problem = checkoutProblem(cart, merchant?.id ?? null);
  if (problem) {
    revalidatePath(PAGE);
    return { formError: CHECKOUT_PROBLEM_MESSAGE[problem], values };
  }
  if (cart.totalCentavos !== expectedTotal) {
    revalidatePath(PAGE);
    return { formError: CART_CHANGED, values };
  }

  let order: Awaited<ReturnType<typeof createPendingOrder>>;
  try {
    // The last valid referral link the buyer followed (US-23); re-checked at payment (US-24).
    // A failed lookup never blocks the purchase: the order is then simply not referred.
    const affiliateId = await referringAffiliateId((await cookies()).get(REF_COOKIE)?.value, user.id).catch(
      (err: unknown) => {
        console.error("placeOrderAction: referral lookup failed", err);
        return null;
      },
    );
    order = await createPendingOrder(user.id, shipping, orderDraft(cart), affiliateId);
  } catch (err) {
    console.error("placeOrderAction: save failed", err);
    return { formError: SAVE_FAILED, values };
  }

  // If this fails the order stays PENDING with no payment; it holds no stock (docs/04 4.1).
  let paymentUrl: string;
  try {
    paymentUrl = await startPayment(order);
  } catch (err) {
    console.error("placeOrderAction: payment start failed", err);
    return { formError: PAYMENT_FAILED, values };
  }
  redirect(paymentUrl);
}
