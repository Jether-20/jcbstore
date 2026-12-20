"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatPeso } from "@/server/domain/money";
import { formFields } from "@/lib/validation/form-data";
import { requireAdmin } from "@/server/auth/session";
import { markPayoutPaid, type MarkPaidResult } from "@/server/services/admin-payouts";

export type MarkPaidState =
  { ok?: true; message?: string; error?: string; referenceError?: string; reference?: string } | undefined;

const REFERENCE_ERROR = "Enter the GCash reference number: 6 to 30 letters or digits.";

/** The GCash reference as typed; spaces are dropped (GCash shows it in groups, e.g. "1234 567 890123"). */
const schema = z
  .object({
    payoutId: z.uuid(),
    reference: z
      .string()
      .transform((value) => value.replace(/\s+/g, ""))
      .pipe(z.string().regex(/^[A-Za-z0-9-]{6,30}$/)),
  })
  .strict();

const ERRORS: Record<Extract<MarkPaidResult, { ok: false }>["reason"], string> = {
  NOT_FOUND: "This payout request no longer exists. Refresh to see the current list.",
  ALREADY_PAID: "This payout was already marked as paid. Refresh to see the current list.",
  PAYEE_NOT_APPROVED:
    "This merchant or affiliate is no longer approved, so the payout cannot be marked as paid. Check their account first.",
  AMOUNT_CHANGED:
    "The items in this payout changed (an order may have been refunded), so it was not marked as paid. Do not send this amount.",
};

/**
 * Marks a payout request paid with the admin's GCash reference (US-31, FR-ADM-08). Admins only.
 * Everything is checked again in the transaction; see markPayoutPaid.
 */
export async function markPaidAction(_prev: MarkPaidState, formData: FormData): Promise<MarkPaidState> {
  const admin = await requireAdmin("/admin/payouts");
  const fields = formFields(formData);
  const typed = fields.reference ?? "";
  const parsed = schema.safeParse(fields);
  if (!parsed.success) {
    const badId = parsed.error.issues.some((issue) => issue.path[0] !== "reference");
    return badId ? { error: ERRORS.NOT_FOUND } : { referenceError: REFERENCE_ERROR, reference: typed };
  }
  const { payoutId, reference } = parsed.data;

  let result: MarkPaidResult;
  try {
    result = await markPayoutPaid(payoutId, reference);
  } catch (err) {
    console.error(JSON.stringify({ event: "payout.mark_paid_failed", adminId: admin.id, payoutId }), err);
    return { error: "Could not mark the payout as paid. Please try again.", reference: typed };
  }
  // Audit line: who marked which payout paid, or why it was refused. Ids, amounts and the reference only.
  console.info(
    JSON.stringify(
      result.ok
        ? {
            event: "payout.paid",
            adminId: admin.id,
            payoutId,
            amountCentavos: result.amountCentavos,
            items: result.items,
            reference,
          }
        : { event: "payout.mark_paid_refused", adminId: admin.id, payoutId, reason: result.reason },
    ),
  );
  if (!result.ok) return { error: ERRORS[result.reason] };

  revalidatePath("/admin/payouts");
  revalidatePath(result.payeeType === "MERCHANT" ? "/merchant" : "/affiliate", "layout");
  return { ok: true, message: `Marked ${formatPeso(result.amountCentavos)} as paid.` };
}
