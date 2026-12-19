"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { requireAdmin } from "@/server/auth/session";
import { MAX_APPROVABLE_LISTED } from "@/server/domain/earnings";
import { approveItems } from "@/server/services/earnings";

export type ApproveState = { ok?: true; message?: string; error?: string } | undefined;

/** Comma-separated ids, as the page sends them: empty, or up to 100 UUIDs. */
const idList = z
  .string()
  .transform((value) => (value === "" ? [] : value.split(",")))
  .pipe(z.array(z.uuid()).max(MAX_APPROVABLE_LISTED));

const schema = z.object({ earningIds: idList, commissionIds: idList }).strict();

const STALE = "Nothing was approved: these items changed since you opened the page. Refresh to see the current list.";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Approves one or all listed earnings and commissions (US-29, FR-ADM-07). Admins only. Every item
 * is checked again on the server; the ones no longer approvable are skipped.
 */
export async function approveAction(_prev: ApproveState, formData: FormData): Promise<ApproveState> {
  await requireAdmin("/admin/earnings");
  const parsed = schema.safeParse(formFields(formData));
  if (!parsed.success) return { error: STALE };
  const { earningIds, commissionIds } = parsed.data;
  const asked = earningIds.length + commissionIds.length;
  if (asked === 0) return { error: STALE };

  const { earnings, commissions } = await approveItems({ earningIds, commissionIds });
  const approved = earnings + commissions;
  if (approved === 0) return { error: STALE };

  revalidatePath("/admin/earnings");
  revalidatePath("/merchant", "layout");
  revalidatePath("/affiliate", "layout");
  const skipped = asked - approved;
  return {
    ok: true,
    message:
      `Approved ${plural(approved, "item")}.` +
      (skipped > 0 ? ` ${plural(skipped, "item")} changed since you opened the page and were skipped.` : ""),
  };
}
