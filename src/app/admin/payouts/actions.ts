"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatPeso } from "@/server/domain/money";
import { formFields } from "@/lib/validation/form-data";
import { requireAdmin } from "@/server/auth/session";
import {
  checkPayout,
  markPayoutPaid,
  type CheckPayoutResult,
  type MarkPaidResult,
} from "@/server/services/admin-payouts";

export type MarkPaidState =
  { ok?: true; message?: string; error?: string; referenceError?: string; reference?: string } | undefined;

const REFERENCE_ERROR = "Enter the GCash reference number: 6 to 30 letters, digits or dashes.";
const DUPLICATE_ERROR = "This reference is already saved on another payout. Check the GCash receipt.";

/**
 * The GCash reference as typed; spaces are dropped (GCash shows it in groups, e.g. "1234 567 890123")
 * and letters are uppercased, so the unique index also catches case variants.
 */
const schema = z
  .object({
    payoutId: z.uuid(),
    reference: z
      .string()
      .transform((value) => value.replace(/\s+/g, "").toUpperCase())
      .pipe(z.string().regex(/^[A-Za-z0-9-]{6,30}$/)),
  })
  .strict();

const ERRORS: Record<Extract<CheckPayoutResult, { ok: false }>["reason"], string> = {
  NOT_FOUND: "This payout request no longer exists. Refresh to see the current list.",
  ALREADY_PAID: "This payout was already marked as paid. Refresh to see the current list.",
  PAYEE_NOT_APPROVED: "This merchant or affiliate is no longer approved. Check their account before paying.",
  AMOUNT_CHANGED: "The items in this payout changed (an order may have been refunded). Do not send this amount.",
};

/** Added when marking paid is refused: the admin may have sent the money already (US-31 security review). */
const SENT_NOTE =
  " It was not marked as paid. If you already sent the money, keep the GCash receipt: this attempt is logged with your reference.";

export type CheckPayoutState = { ready: true; amount: string } | { ready: false; error: string };

/**
 * The read-only check the "Mark as paid" dialog runs when it opens, before the admin sends any money
 * (US-31 security review). Admins only. Changes nothing.
 */
export async function checkPayoutAction(payoutId: string): Promise<CheckPayoutState> {
  await requireAdmin("/admin/payouts");
  if (!z.uuid().safeParse(payoutId).success) return { ready: false, error: ERRORS.NOT_FOUND };
  try {
    const result = await checkPayout(payoutId);
    return result.ok
      ? { ready: true, amount: formatPeso(result.amountCentavos) }
      : { ready: false, error: ERRORS[result.reason] };
  } catch (err) {
    console.error(JSON.stringify({ event: "payout.check_failed", payoutId }), err);
    return { ready: false, error: "Could not check this payout. Please try again." };
  }
}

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
        : { event: "payout.mark_paid_refused", adminId: admin.id, payoutId, reason: result.reason, reference },
    ),
  );
  if (!result.ok) {
    // A reused reference is a typing problem: it stays in the dialog to be fixed.
    if (result.reason === "DUPLICATE_REFERENCE") return { referenceError: DUPLICATE_ERROR, reference: typed };
    return { error: ERRORS[result.reason] + SENT_NOTE };
  }

  revalidatePath("/admin/payouts");
  revalidatePath(result.payeeType === "MERCHANT" ? "/merchant" : "/affiliate", "layout");
  return { ok: true, message: `Marked ${formatPeso(result.amountCentavos)} as paid.` };
}
