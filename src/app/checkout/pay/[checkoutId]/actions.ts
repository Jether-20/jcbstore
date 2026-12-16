"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { isSimulatedCheckoutId } from "@/server/payments/simulated";

export type SimulatedOutcome = "paid" | "failed";

/**
 * "Pay" or "Cancel" on the simulated GCash page (US-15). Only the order's customer can answer, and
 * only while the order is `PENDING`. The customer then returns to the result page, which waits for
 * confirmation. US-16 sends the signed "payment paid" or "payment failed" event from here.
 */
export async function simulatePaymentAction(checkoutId: string, outcome: SimulatedOutcome) {
  const user = await requireUser(`/checkout/pay/${checkoutId}`);
  if (!isSimulatedCheckoutId(checkoutId) || (outcome !== "paid" && outcome !== "failed")) redirect("/");

  const order = await prisma.order.findFirst({
    where: { paymongoCheckoutId: checkoutId, customerId: user.id },
    select: { orderNumber: true },
  });
  if (!order) redirect("/");
  redirect(`/checkout/result?order=${encodeURIComponent(order.orderNumber)}`);
}
