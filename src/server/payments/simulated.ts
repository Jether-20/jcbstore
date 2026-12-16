import "server-only";
import { randomUUID } from "node:crypto";
import type { PaymentProvider } from "./provider";

/** Checkout ids of the simulated provider start with this. */
export const SIMULATED_CHECKOUT_PREFIX = "sim_";

/** `sim_` and a UUID: hard to guess, and the page checks the customer anyway. */
export const isSimulatedCheckoutId = (id: string) =>
  /^sim_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);

/**
 * Simulated GCash (US-15): sends the customer to the app's own test payment page instead of a
 * payment company. No money moves. The result comes back as a signed event (US-16).
 */
export const simulatedProvider: PaymentProvider = {
  name: "simulated",
  async createCheckout() {
    const checkoutId = `${SIMULATED_CHECKOUT_PREFIX}${randomUUID()}`;
    return { checkoutId, redirectUrl: `/checkout/pay/${checkoutId}` };
  },
};
