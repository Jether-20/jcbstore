"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { requireAdmin } from "@/server/auth/session";
import { markDeliveredByAdmin } from "@/server/services/admin-orders";

export type DeliveredState = { ok?: true; message?: string; error?: string } | undefined;

const schema = z.object({ id: z.uuid() }).strict();
const STALE = "This order changed since you opened it. Refresh the page to see its status.";

/** Marks a shipped merchant order delivered for the merchant (US-39, FR-ADM-09). Admins only. */
export async function markDeliveredAction(_prev: DeliveredState, formData: FormData): Promise<DeliveredState> {
  await requireAdmin("/admin/orders");
  const parsed = schema.safeParse(formFields(formData));
  if (!parsed.success) return { error: STALE };
  if (!(await markDeliveredByAdmin(parsed.data.id))) return { error: STALE };

  revalidatePath("/admin/orders", "layout");
  revalidatePath("/merchant", "layout");
  revalidatePath("/account/orders", "layout");
  return { ok: true, message: "Marked as delivered. The return window starts now." };
}
