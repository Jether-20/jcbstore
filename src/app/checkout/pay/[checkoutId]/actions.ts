"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { getPaymentProvider } from "@/server/payments/provider";
import { isSimulatedCheckoutId } from "@/server/payments/simulated";
import { signPayload } from "@/server/payments/signature";
import type { PaymentEvent } from "@/server/payments/events";
import { handlePaymentWebhook, webhookSecret } from "@/server/services/payment-webhook";

export type SimulatedOutcome = "paid" | "failed";

/**
 * "Pay" or "Cancel" on the simulated GCash page (US-15, US-16). Only the order's customer can answer,
 * and only while the order is `PENDING`. Like a payment company, it sends a signed "payment paid" or
 * "payment failed" event to the webhook handler (in-process: previews block the app calling its own
 * URL), then returns the customer to the result page, which shows the new status.
 */
export async function simulatePaymentAction(checkoutId: string, outcome: SimulatedOutcome) {
  const user = await requireUser(`/checkout/pay/${checkoutId}`);
  // Only while simulated GCash is the payment provider: with a real one, this page must not pay orders.
  if (getPaymentProvider().name !== "simulated" || !isSimulatedCheckoutId(checkoutId)) redirect("/");
  if (outcome !== "paid" && outcome !== "failed") redirect("/");

  const order = await prisma.order.findFirst({
    where: { paymongoCheckoutId: checkoutId, customerId: user.id },
    select: { orderNumber: true, status: true, totalCentavos: true },
  });
  if (!order) redirect("/");

  if (order.status === "PENDING") {
    const now = new Date();
    const event: PaymentEvent = {
      // One id per checkout and outcome: a double click or a second tab is a duplicate, not a second
      // payment to return (US-41 post-merge review L6).
      id: `evt_${checkoutId}_${outcome}`,
      type: outcome === "paid" ? "payment.paid" : "payment.failed",
      data: { checkoutId, amountCentavos: order.totalCentavos, currency: "PHP" },
      createdAt: now.toISOString(),
    };
    const body = JSON.stringify(event);
    try {
      const { result } = await handlePaymentWebhook(body, signPayload(body, webhookSecret(), now), now);
      if (result !== "processed") console.warn(`simulated payment: event ${event.id} ${result}`);
    } catch (err) {
      // The result page keeps waiting; the order stays PENDING.
      console.error("simulated payment: could not send the event", err);
    }
  }
  redirect(`/checkout/result?order=${encodeURIComponent(order.orderNumber)}`);
}
