import { afterEach, describe, expect, it, vi } from "vitest";

// Payment provider selection and the simulated GCash provider (US-15).
vi.mock("server-only", () => ({}));
const { getPaymentProvider } = await import("@/server/payments/provider");
const { isSimulatedCheckoutId, simulatedProvider } = await import("@/server/payments/simulated");

afterEach(() => vi.unstubAllEnvs());

describe("getPaymentProvider", () => {
  it("uses simulated GCash by default", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "");
    expect(getPaymentProvider().name).toBe("simulated");
  });

  it("refuses an unknown provider", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "paymongo");
    expect(() => getPaymentProvider()).toThrow('Unknown PAYMENT_PROVIDER "paymongo"');
  });
});

describe("simulatedProvider", () => {
  it("makes a new hard-to-guess checkout id and sends the customer to the test page", async () => {
    const order = { id: "o1", orderNumber: "JCB-20261216-0001", totalCentavos: 100 };
    const a = await simulatedProvider.createCheckout(order);
    const b = await simulatedProvider.createCheckout(order);
    expect(isSimulatedCheckoutId(a.checkoutId)).toBe(true);
    expect(a.checkoutId).not.toBe(b.checkoutId);
    expect(a.redirectUrl).toBe(`/checkout/pay/${a.checkoutId}`);
  });

  it("recognizes only its own checkout ids", () => {
    expect(isSimulatedCheckoutId("sim_019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3")).toBe(true);
    for (const bad of ["019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3", "sim_", "sim_../../x", "cs_abc"]) {
      expect(isSimulatedCheckoutId(bad)).toBe(false);
    }
  });
});
