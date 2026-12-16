import "server-only";
import { prisma } from "@/lib/db";
import { getPaymentProvider, type PaymentOrder } from "@/server/payments/provider";

/**
 * Starts paying an order (US-15): asks the payment provider for a checkout, saves its id on the order
 * and returns where to send the customer. The order stays `PENDING`; only a verified webhook event
 * changes it (US-16, FR-ORD-05).
 */
export async function startPayment(order: PaymentOrder): Promise<string> {
  const { checkoutId, redirectUrl } = await getPaymentProvider().createCheckout(order);
  await prisma.order.update({ where: { id: order.id }, data: { paymongoCheckoutId: checkoutId } });
  return redirectUrl;
}
