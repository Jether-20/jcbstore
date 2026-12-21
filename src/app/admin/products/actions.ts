"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { requireAdmin } from "@/server/auth/session";
import { setProductActiveByAdmin } from "@/server/services/admin-products";

export type AdminProductState = { ok?: true; message?: string; error?: string } | undefined;

const schema = z.object({ id: z.uuid(), active: z.enum(["true", "false"]) }).strict();
const STALE = "This product changed since you opened the page. Refresh to see its status.";

/**
 * Deactivates any product, or activates one an admin deactivated (US-34, FR-ADM-04). Admins only.
 * A deactivated product leaves the store at once; its merchant cannot activate it again.
 */
export async function setProductActiveByAdminAction(
  _prev: AdminProductState,
  formData: FormData,
): Promise<AdminProductState> {
  const admin = await requireAdmin("/admin/products");
  const parsed = schema.safeParse(formFields(formData));
  if (!parsed.success) return { error: STALE };
  const { id } = parsed.data;
  const active = parsed.data.active === "true";

  if (!(await setProductActiveByAdmin(id, active))) return { error: STALE };
  // Audit line: who hid or showed which product.
  console.info(
    JSON.stringify({
      event: active ? "product.admin_activated" : "product.admin_deactivated",
      adminId: admin.id,
      productId: id,
    }),
  );

  // The store, the merchant's list and this page all change.
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: active
      ? "Product activated. It is back to how its merchant had it."
      : "Product deactivated. It is hidden from the store, and the merchant cannot activate it again.",
  };
}
