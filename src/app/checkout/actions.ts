"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCart } from "@/lib/cart";
import { formFields } from "@/lib/validation/form-data";
import { checkoutSchema, type CheckoutField } from "@/lib/validation/checkout";
import { requireUser } from "@/server/auth/session";
import { CHECKOUT_PROBLEM_MESSAGE, checkoutProblem, orderDraft } from "@/server/domain/checkout";
import { createPendingOrder } from "@/server/services/orders";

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
const CART_CHANGED = "Your cart changed since you opened this page. Check the new total, then place your order.";

/**
 * Places an order (US-14, FR-ORD-01–03, 08). The cart, prices and stock are read again on the server;
 * the form only sends shipping details and the total the customer saw. The order is `PENDING` until
 * PayMongo confirms the payment (US-15, US-16); the cart is kept until then.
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

  let orderNumber: string;
  try {
    ({ orderNumber } = await createPendingOrder(user.id, shipping, orderDraft(cart)));
  } catch (err) {
    console.error("placeOrderAction: save failed", err);
    return { formError: SAVE_FAILED, values };
  }
  redirect(`/checkout/result?order=${encodeURIComponent(orderNumber)}`);
}
