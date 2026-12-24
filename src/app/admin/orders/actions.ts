"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { GCASH_REFERENCE_ERROR, gcashReferenceSchema } from "@/lib/validation/gcash-reference";
import { requireAdmin } from "@/server/auth/session";
import { formatDateTime } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { ORDER_NUMBER_PATTERN } from "@/server/domain/checkout";
import { checkRefund, markDeliveredByAdmin, refundOrder, type RefundResult } from "@/server/services/admin-orders";
import {
  checkUnappliedRefund,
  recordUnappliedRefund,
  type UnappliedRefundResult,
} from "@/server/services/unapplied-payments";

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

export type RefundState =
  | { ok?: true; message?: string; warning?: string; error?: string; referenceError?: string; reference?: string }
  | undefined;

const refundSchema = z
  .object({ orderNumber: z.string().regex(ORDER_NUMBER_PATTERN), reference: gcashReferenceSchema })
  .strict();

export type CheckRefundState = { ready: true; windowEnds: string | null } | { ready: false; error: string };

/** Less than this left in the return window: no new refund starts (US-43 security review M1). */
const MIN_WINDOW_LEFT_MS = 15 * 60 * 1000;

/**
 * The read-only check the refund dialog runs when it opens, before the admin sends money (US-43
 * security review M1, like checkPayoutAction). Admins only. refundOrderAction checks everything again.
 */
export async function checkRefundAction(orderNumber: string): Promise<CheckRefundState> {
  await requireAdmin("/admin/orders");
  if (!ORDER_NUMBER_PATTERN.test(orderNumber)) return { ready: false, error: REFUND_ERRORS.NOT_FOUND };
  try {
    const now = new Date();
    const result = await checkRefund(orderNumber, now);
    if (!result.ok) return { ready: false, error: REFUND_ERRORS[result.reason] };
    const end = result.windowEndsAt;
    if (end && end.getTime() - now.getTime() < MIN_WINDOW_LEFT_MS) {
      return {
        ready: false,
        error: "The return window ends in less than 15 minutes, too soon to send the money and refund. Do not send it.",
      };
    }
    return { ready: true, windowEnds: end && formatDateTime(end) };
  } catch (err) {
    console.error(JSON.stringify({ event: "order.refund_check_failed", orderNumber }), err);
    return { ready: false, error: "Could not check this order. Please try again." };
  }
}

const DUPLICATE_REFERENCE = "This reference is already saved on another refund or a payout. Check the GCash receipt.";
/** Added when a refund is refused: the admin sends the money first (US-43), so it may be sent already. */
const SENT_NOTE =
  " It was not refunded. If you already sent the money, keep the GCash receipt and tell the other admins: this attempt is logged with your reference, and the merchant's earning from this order must not be approved for payout until it is settled.";

const REFUND_ERRORS: Record<Exclude<Extract<RefundResult, { ok: false }>["reason"], "DUPLICATE_REFERENCE">, string> = {
  NOT_FOUND: "This order no longer exists. Refresh the page.",
  NOT_PAID: "Only a paid order can be refunded. Refresh the page to see its status.",
  RETURN_WINDOW_CLOSED: "The return window of this order has ended. It can no longer be refunded.",
  IN_PAYOUT_REQUEST:
    "A merchant or affiliate has a payout request with money from this order. Pay or cancel that request first.",
};

/**
 * Refunds a full paid order (US-32, FR-ADM-06, FR-PAY-07). Admins only. Everything is checked
 * again in the transaction; see refundOrder. The admin first returns the money to the buyer in GCash,
 * then enters the reference, which is saved with the admin on the order (US-43).
 */
export async function refundOrderAction(_prev: RefundState, formData: FormData): Promise<RefundState> {
  const admin = await requireAdmin("/admin/orders");
  const fields = formFields(formData);
  const typed = fields.reference ?? "";
  const parsed = refundSchema.safeParse(fields);
  if (!parsed.success) {
    const badOrder = parsed.error.issues.some((issue) => issue.path[0] !== "reference");
    return badOrder ? { error: REFUND_ERRORS.NOT_FOUND } : { referenceError: GCASH_REFERENCE_ERROR, reference: typed };
  }
  const { orderNumber, reference } = parsed.data;

  let result: RefundResult;
  try {
    result = await refundOrder(orderNumber, { adminId: admin.id, reference });
  } catch (err) {
    // With the reference: the money may be sent already (US-43 security review L3).
    console.error(JSON.stringify({ event: "order.refund_failed", adminId: admin.id, orderNumber, reference }), err);
    return {
      error:
        "Could not refund the order. Please try again. If you already sent the money, keep the GCash receipt: this attempt is logged with your reference.",
      reference: typed,
    };
  }
  // Audit line: who refunded which order, or why it was refused. Ids and counts only.
  console.info(
    JSON.stringify(
      result.ok
        ? {
            event: "order.refunded",
            adminId: admin.id,
            orderId: result.orderId,
            orderNumber,
            reversed: result.reversed,
            paidItems: result.paidItems,
            paidCentavos: result.paidCentavos,
            reference,
          }
        : { event: "order.refund_refused", adminId: admin.id, orderNumber, reason: result.reason, reference },
    ),
  );
  if (!result.ok) {
    // A reused reference is a typing problem: it stays in the dialog to be fixed.
    if (result.reason === "DUPLICATE_REFERENCE") return { referenceError: DUPLICATE_REFERENCE, reference: typed };
    // The page the admin saw is stale: show the current status or the blocked state.
    revalidatePath(`/admin/orders/${orderNumber}`);
    return { error: REFUND_ERRORS[result.reason] + SENT_NOTE };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/merchant", "layout");
  revalidatePath("/affiliate", "layout");
  revalidatePath("/account/orders", "layout");
  return {
    ok: true,
    message: `Order ${orderNumber} refunded with GCash reference ${reference}.`,
    ...(result.paidItems > 0 && {
      warning: `${formatPeso(result.paidCentavos)} was already paid out to merchants or affiliates and was not reversed.`,
    }),
  };
}

// US-41 (FR-ORD-11): a payment the shop received but could not apply is returned by an admin in
// GCash and recorded here with the reference, one payment at a time.

const UNAPPLIED_ERRORS = {
  NOT_FOUND: "This payment no longer exists. Refresh the page.",
  ALREADY_REFUNDED: "This payment was already returned by another admin. Do not send money.",
} as const;

const unappliedSchema = z.object({ paymentId: z.uuid(), reference: gcashReferenceSchema }).strict();

export type CheckUnappliedState = { ready: true; amount: string; simulated: boolean } | { ready: false; error: string };

/** Read-only check the "Record refund" dialog runs when it opens, before the admin sends money. */
export async function checkUnappliedRefundAction(paymentId: string): Promise<CheckUnappliedState> {
  await requireAdmin("/admin/orders");
  if (!z.uuid().safeParse(paymentId).success) return { ready: false, error: UNAPPLIED_ERRORS.NOT_FOUND };
  try {
    const result = await checkUnappliedRefund(paymentId);
    return result.ok
      ? { ready: true, amount: formatPeso(result.amountCentavos), simulated: result.simulated }
      : { ready: false, error: UNAPPLIED_ERRORS[result.reason] };
  } catch (err) {
    console.error(JSON.stringify({ event: "payment.unapplied_check_failed", paymentId }), err);
    return { ready: false, error: "Could not check this payment. Please try again." };
  }
}

/** Records that an unapplied payment was returned (US-41). Admins only; everything is checked again. */
export async function recordUnappliedRefundAction(_prev: RefundState, formData: FormData): Promise<RefundState> {
  const admin = await requireAdmin("/admin/orders");
  const fields = formFields(formData);
  const typed = fields.reference ?? "";
  const parsed = unappliedSchema.safeParse(fields);
  if (!parsed.success) {
    const badId = parsed.error.issues.some((issue) => issue.path[0] !== "reference");
    return badId ? { error: UNAPPLIED_ERRORS.NOT_FOUND } : { referenceError: GCASH_REFERENCE_ERROR, reference: typed };
  }
  const { paymentId, reference } = parsed.data;

  let result: UnappliedRefundResult;
  try {
    result = await recordUnappliedRefund(paymentId, { adminId: admin.id, reference });
  } catch (err) {
    console.error(
      JSON.stringify({ event: "payment.unapplied_refund_failed", adminId: admin.id, paymentId, reference }),
      err,
    );
    return {
      error:
        "Could not record the refund. Please try again. If you already sent the money, keep the GCash receipt: this attempt is logged with your reference.",
      reference: typed,
    };
  }
  console.info(
    JSON.stringify(
      result.ok
        ? {
            event: "payment.unapplied_refunded",
            adminId: admin.id,
            paymentId,
            orderNumber: result.orderNumber,
            amountCentavos: result.amountCentavos,
            reference,
          }
        : { event: "payment.unapplied_refund_refused", adminId: admin.id, paymentId, reason: result.reason, reference },
    ),
  );
  if (!result.ok) {
    if (result.reason === "DUPLICATE_REFERENCE") return { referenceError: DUPLICATE_REFERENCE, reference: typed };
    revalidatePath("/admin/orders", "layout");
    return {
      error:
        UNAPPLIED_ERRORS[result.reason] +
        " If you already sent the money, keep the GCash receipt and tell the other admins: this attempt is logged with your reference.",
    };
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/account/orders", "layout");
  revalidatePath("/checkout/result");
  return {
    ok: true,
    message: `Refund of ${formatPeso(result.amountCentavos)} for order ${result.orderNumber} recorded with GCash reference ${reference}.`,
  };
}
