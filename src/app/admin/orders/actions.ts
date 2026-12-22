"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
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

export type RefundState = { ok?: true; message?: string; warning?: string; error?: string } | undefined;

const refundSchema = z.object({ orderNumber: z.string().regex(ORDER_NUMBER_PATTERN) }).strict();

const REFUND_ERRORS: Record<Extract<RefundResult, { ok: false }>["reason"], string> = {
  NOT_FOUND: "This order no longer exists. Refresh the page.",
  NOT_PAID: "Only a paid order can be refunded. Refresh the page to see its status.",
  RETURN_WINDOW_CLOSED: "The return window of this order has ended. It can no longer be refunded.",
  IN_PAYOUT_REQUEST:
    "A merchant or affiliate has a payout request with money from this order. Pay or cancel that request first.",
};

/**
 * Refunds a full paid order (US-32, FR-ADM-06, FR-PAY-07). Admins only. Everything is checked
 * again in the transaction; see refundOrder. The admin returns the money to the buyer in GCash.
 */
export async function refundOrderAction(_prev: RefundState, formData: FormData): Promise<RefundState> {
  const admin = await requireAdmin("/admin/orders");
  const parsed = refundSchema.safeParse(formFields(formData));
  if (!parsed.success) return { error: REFUND_ERRORS.NOT_FOUND };
  const { orderNumber } = parsed.data;

  let result: RefundResult;
  try {
    result = await refundOrder(orderNumber);
  } catch (err) {
    console.error(JSON.stringify({ event: "order.refund_failed", adminId: admin.id, orderNumber }), err);
    return { error: "Could not refund the order. Please try again." };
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
          }
        : { event: "order.refund_refused", adminId: admin.id, orderNumber, reason: result.reason },
    ),
  );
  if (!result.ok) {
    // The page the admin saw is stale: show the current status or the blocked state.
    revalidatePath(`/admin/orders/${orderNumber}`);
    return { error: REFUND_ERRORS[result.reason] };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/merchant", "layout");
  revalidatePath("/affiliate", "layout");
  revalidatePath("/account/orders", "layout");
  return {
    ok: true,
    message: `Order ${orderNumber} refunded. Return the money to the customer in GCash.`,
    ...(result.paidItems > 0 && {
      warning: `${formatPeso(result.paidCentavos)} was already paid out to merchants or affiliates and was not reversed.`,
    }),
  };
}
