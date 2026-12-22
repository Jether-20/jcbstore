"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatPeso } from "@/server/domain/money";
import { formFields } from "@/lib/validation/form-data";
import { requireAdmin } from "@/server/auth/session";
import { cleanLine, UNSAFE_TEXT } from "@/lib/validation/merchant";
import { CANCEL_REASON_MAX, CANCEL_REASON_MIN } from "@/server/domain/payout";
import {
  cancelPayout,
  checkPayout,
  markPayoutPaid,
  type CancelPayoutResult,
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
  CANCELLED:
    "This request was cancelled by an admin. Do not send money. If you already sent it, keep the GCash receipt and contact the payee: its items are back in their balance.",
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
        : {
            // A payment attempt on a cancelled request is easy to find (US-42 security review M1).
            event: result.reason === "CANCELLED" ? "payout.mark_paid_after_cancel" : "payout.mark_paid_refused",
            adminId: admin.id,
            payoutId,
            reason: result.reason,
            reference,
          },
    ),
  );
  if (!result.ok) {
    // A reused reference is a typing problem: it stays in the dialog to be fixed.
    if (result.reason === "DUPLICATE_REFERENCE") return { referenceError: DUPLICATE_ERROR, reference: typed };
    // The cancelled message already says what to do if the money was sent.
    return { error: result.reason === "CANCELLED" ? ERRORS.CANCELLED : ERRORS[result.reason] + SENT_NOTE };
  }

  revalidatePath("/admin/payouts");
  revalidatePath(result.payeeType === "MERCHANT" ? "/merchant" : "/affiliate", "layout");
  return { ok: true, message: `Marked ${formatPeso(result.amountCentavos)} as paid.` };
}

// ---------------------------------------------------------------- cancel a stuck request (US-42)

export type CancelPayoutState =
  { ok?: true; message?: string; error?: string; reasonError?: string; reason?: string } | undefined;

const REASON_ERROR = `Say why, in ${CANCEL_REASON_MIN} to ${CANCEL_REASON_MAX} characters, without < or >.`;

const cancelSchema = z
  .object({
    payoutId: z.uuid(),
    reason: z
      .string()
      .transform(cleanLine)
      .pipe(
        z
          .string()
          .min(CANCEL_REASON_MIN)
          .max(CANCEL_REASON_MAX)
          .refine((value) => !UNSAFE_TEXT.test(value)),
      ),
  })
  .strict();

const CANCEL_ERRORS: Record<Extract<CancelPayoutResult, { ok: false }>["reason"], string> = {
  NOT_FOUND: ERRORS.NOT_FOUND,
  NOT_OPEN: "This payout request is no longer open (it was paid or cancelled). Refresh to see the current list.",
};

/**
 * Cancels a payout request that cannot be paid (US-42, FR-ADM-08). Admins only. The reason is shown
 * to the payee; the items go back to their balance. Everything is checked again in the transaction.
 */
export async function cancelPayoutAction(_prev: CancelPayoutState, formData: FormData): Promise<CancelPayoutState> {
  const admin = await requireAdmin("/admin/payouts");
  const fields = formFields(formData);
  const typed = fields.reason ?? "";
  const parsed = cancelSchema.safeParse(fields);
  if (!parsed.success) {
    const badId = parsed.error.issues.some((issue) => issue.path[0] !== "reason");
    return badId ? { error: ERRORS.NOT_FOUND } : { reasonError: REASON_ERROR, reason: typed };
  }
  const { payoutId, reason } = parsed.data;

  let result: CancelPayoutResult;
  try {
    result = await cancelPayout(payoutId, admin.id, reason);
  } catch (err) {
    console.error(JSON.stringify({ event: "payout.cancel_failed", adminId: admin.id, payoutId }), err);
    return { error: "Could not cancel the payout request. Please try again.", reason: typed };
  }
  // Audit line: who cancelled which payout, or why it was refused. Ids, amounts and the reason only.
  console.info(
    JSON.stringify(
      result.ok
        ? {
            event: "payout.cancelled",
            adminId: admin.id,
            payoutId,
            amountCentavos: result.amountCentavos,
            released: result.released,
            reason,
          }
        : { event: "payout.cancel_refused", adminId: admin.id, payoutId, reason: result.reason },
    ),
  );
  if (!result.ok) return { error: CANCEL_ERRORS[result.reason] };

  revalidatePath("/admin/payouts");
  revalidatePath("/admin");
  revalidatePath(result.payeeType === "MERCHANT" ? "/merchant" : "/affiliate", "layout");
  return { ok: true, message: `Cancelled the ${formatPeso(result.amountCentavos)} payout request.` };
}
