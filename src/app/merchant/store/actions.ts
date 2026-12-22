"use server";

import { revalidatePath } from "next/cache";
import { formFields } from "@/lib/validation/form-data";
import { storeProfileSchema, type StoreProfileField } from "@/lib/validation/merchant";
import { storeHref } from "@/server/domain/product-list";
import { requireMerchant } from "@/server/auth/session";
import { updateStoreProfile } from "@/server/services/merchant-store";

export type StoreProfileValues = Record<StoreProfileField, string>;

export type StoreProfileState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<StoreProfileField, string>>;
      /** Unexpected failure, shown above the button. */
      formError?: string;
      /** Typed values, so the form keeps them after an error. */
      values?: StoreProfileValues;
      /** Set on success; a new value each save, so the form shows the toast again. */
      savedAt?: number;
    }
  | undefined;

const PAGE = "/merchant/store";
const SAVE_FAILED = "Could not save your store profile. Please try again.";
const FIELDS: StoreProfileField[] = ["description", "contactNumber", "gcashNumber"];

/** A merchant edits their own store profile (US-38). The merchant comes from the session only. */
export async function updateStoreProfileAction(
  _prev: StoreProfileState,
  formData: FormData,
): Promise<StoreProfileState> {
  const { user, merchant } = await requireMerchant(PAGE);

  const values = Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as StoreProfileValues;
  const parsed = storeProfileSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<StoreProfileField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as StoreProfileField;
      // An unknown field (storeName, slug, status…) only happens when the form was tampered with.
      if (issue.code === "unrecognized_keys" || !FIELDS.includes(field)) return { formError: SAVE_FAILED, values };
      fieldErrors[field] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  let result;
  try {
    result = await updateStoreProfile(merchant.id, user.id, parsed.data);
  } catch (err) {
    console.error("updateStoreProfileAction: save failed", err);
    return { formError: SAVE_FAILED, values };
  }
  // Suspended since the page was opened: nothing was saved.
  if (!result.ok) return { formError: "Your store can no longer be edited.", values };

  revalidatePath(PAGE);
  revalidatePath(storeHref(result.slug));
  return { savedAt: Date.now() };
}
