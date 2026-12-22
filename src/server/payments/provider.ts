import "server-only";
import { simulatedProvider } from "./simulated";

/** What a payment provider needs to start paying an order. */
export type PaymentOrder = { id: string; orderNumber: string; totalCentavos: number };

/** Where to send the customer, and the provider's id for this checkout (saved on the order). */
export type ProviderCheckout = { checkoutId: string; redirectUrl: string };

/**
 * A payment provider (docs/04 4.1, US-15). Checkout only calls `createCheckout`; the payment result
 * always arrives later as a signed webhook event (US-16). Simulated GCash is the only provider in v1;
 * PayMongo can be added as another one without changing checkout.
 */
export interface PaymentProvider {
  readonly name: string;
  createCheckout(order: PaymentOrder): Promise<ProviderCheckout>;
}

const PROVIDERS: Record<string, PaymentProvider> = { simulated: simulatedProvider };

/** The provider named by `PAYMENT_PROVIDER` (default `simulated`). An unknown name is a setup error. */
export function getPaymentProvider(): PaymentProvider {
  const name = process.env.PAYMENT_PROVIDER?.trim() || "simulated";
  const provider = PROVIDERS[name];
  if (!provider) throw new Error(`Unknown PAYMENT_PROVIDER "${name}"`);
  return provider;
}

/** Payments are simulated: no real money moves (US-41 security review M3 labels admin refunds so). */
export function isSimulatedPayments(): boolean {
  return (process.env.PAYMENT_PROVIDER?.trim() || "simulated") === "simulated";
}
