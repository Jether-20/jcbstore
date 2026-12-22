"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { GCASH_REFERENCE_ERROR, gcashReferenceSchema } from "@/lib/validation/gcash-reference";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { ORDER_NUMBER_PATTERN } from "@/server/domain/checkout";
import { markDeliveredByAdmin, refundOrder, type RefundResult } from "@/server/services/admin-orders";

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

const DUPLICATE_REFERENCE = "This reference is already saved on another refund. Check the GCash receipt.";
/** Added when a refund is refused: the admin sends the money first (US-43), so it may be sent already. */
const SENT_NOTE =
  " It was not refunded. If you already sent the money, keep the GCash receipt: this attempt is logged with your reference.";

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
    console.error(JSON.stringify({ event: "order.refund_failed", adminId: admin.id, orderNumber }), err);
    return { error: "Could not refund the order. Please try again.", reference: typed };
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
