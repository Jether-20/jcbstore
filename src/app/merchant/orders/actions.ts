"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { requireMerchant } from "@/server/auth/session";
import { advanceMerchantOrder } from "@/server/services/merchant-orders";

export type AdvanceState = { ok?: true; message?: string; error?: string } | undefined;

const schema = z.object({ id: z.uuid(), from: z.enum(["TO_SHIP", "SHIPPED"]) }).strict();

const STALE = "This order changed since you opened it, or cannot be marked delivered yet. Refresh the page.";
const DONE = { SHIPPED: "Marked as shipped.", DELIVERED: "Marked as delivered. The return window starts now." };

/**
 * Marks the merchant's own order shipped or delivered (US-27, FR-MER-06). The form sends the status
 * the merchant saw; the change applies only if the order is still in it.
 */
export async function advanceOrderAction(_prev: AdvanceState, formData: FormData): Promise<AdvanceState> {
  const { merchant } = await requireMerchant("/merchant/orders");
  const parsed = schema.safeParse(formFields(formData));
  if (!parsed.success) return { error: STALE };

  const to = await advanceMerchantOrder(merchant.id, parsed.data.id, parsed.data.from);
  if (!to) return { error: STALE };

  revalidatePath("/merchant", "layout");
  revalidatePath("/account/orders", "layout");
  return { ok: true, message: DONE[to] };
}
