"use server";

import { revalidatePath } from "next/cache";
import { formFields } from "@/lib/validation/form-data";
import { RATE_FIELDS, ratesSchema, type RateField } from "@/lib/validation/settings";
import { requireAdmin } from "@/server/auth/session";
import { updateRates } from "@/server/services/settings";

export type RatesValues = Record<RateField, string>;

export type RatesState =
  | {
      fieldErrors?: Partial<Record<RateField, string>>;
      formError?: string;
      /** What was typed, so the form keeps it after an error. */
      values?: RatesValues;
      /** Set on success; a new value each save, so the form shows the toast again. */
      savedAt?: number;
    }
  | undefined;

const STALE = "The settings changed since you opened this page. Refresh to see the current rates, then try again.";
const SAVE_FAILED = "Could not save the settings. Please try again.";

/** Saves the platform fee and commission rates (US-33, FR-ADM-05). Admins only. */
export async function updateRatesAction(_prev: RatesState, formData: FormData): Promise<RatesState> {
  const admin = await requireAdmin("/admin/settings");
  const values = Object.fromEntries(RATE_FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as RatesValues;
  const parsed = ratesSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<RateField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      // An unknown field or a bad version only happens when the form was tampered with.
      if (issue.code === "unrecognized_keys" || !RATE_FIELDS.includes(field as RateField))
        return { formError: SAVE_FAILED, values };
      fieldErrors[field as RateField] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  let saved: boolean;
  try {
    saved = await updateRates(parsed.data);
  } catch {
    // No error details in the log: they can hold query values.
    console.error(JSON.stringify({ event: "settings.rates_update_failed", adminId: admin.id }));
    return { formError: SAVE_FAILED, values };
  }
  if (!saved) return { formError: STALE, values };
  // Audit line: who changed the rates and to what. No personal data.
  const { platformFee, defaultCommission, minCommission, maxCommission } = parsed.data;
  console.info(
    JSON.stringify({
      event: "settings.rates_updated",
      adminId: admin.id,
      platformFee,
      defaultCommission,
      minCommission,
      maxCommission,
    }),
  );

  revalidatePath("/", "layout");
  return { savedAt: Date.now() };
}
