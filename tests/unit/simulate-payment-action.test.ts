import { beforeEach, describe, expect, it, vi } from "vitest";

// simulatePaymentAction (US-15) with the session, database and Next.js mocked.
const ID = "sim_019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  findFirst: vi.fn(),
  handle: vi.fn(),
  provider: { name: "simulated" },
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/db", () => ({ prisma: { order: { findFirst: mocks.findFirst } } }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/server/payments/provider", () => ({ getPaymentProvider: () => mocks.provider }));
vi.mock("@/server/services/payment-webhook", () => ({
  handlePaymentWebhook: mocks.handle,
  webhookSecret: () => "s".repeat(64),
}));

const { simulatePaymentAction } = await import("@/app/checkout/pay/[checkoutId]/actions");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.provider.name = "simulated";
  mocks.findFirst.mockResolvedValue({ orderNumber: "JCB-20261216-0001", status: "PENDING", totalCentavos: 33_000 });
  mocks.handle.mockResolvedValue({ status: 200, result: "processed" });
});

describe("simulatePaymentAction", () => {
  it("returns the customer to the result page of their own order", async () => {
    await expect(simulatePaymentAction(ID, "paid")).rejects.toThrow(
      "REDIRECT:/checkout/result?order=JCB-20261216-0001",
    );
    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { paymongoCheckoutId: ID, customerId: "user-1" } }),
    );
  });

  it("sends anyone else, a bad id or a bad outcome home", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(simulatePaymentAction(ID, "failed")).rejects.toThrow("REDIRECT:/");
    await expect(simulatePaymentAction("sim_x", "paid")).rejects.toThrow("REDIRECT:/");
    await expect(simulatePaymentAction(ID, "refunded" as never)).rejects.toThrow("REDIRECT:/");
  });

  it("sends a signed paid or failed event for a pending order", async () => {
    const { verifySignature } = await import("@/server/payments/signature");
    await expect(simulatePaymentAction(ID, "paid")).rejects.toThrow("REDIRECT");
    await expect(simulatePaymentAction(ID, "failed")).rejects.toThrow("REDIRECT");
    const [[paidBody, paidSig], [failedBody]] = mocks.handle.mock.calls;
    expect(JSON.parse(paidBody)).toMatchObject({
      type: "payment.paid",
      data: { checkoutId: ID, amountCentavos: 33_000, currency: "PHP" },
    });
    expect(JSON.parse(failedBody)).toMatchObject({ type: "payment.failed", data: { checkoutId: ID } });
    expect(verifySignature(paidBody, paidSig, "s".repeat(64), new Date()).ok).toBe(true);
  });

  it("uses one event id per checkout and outcome, so a double click is a duplicate (US-41 L6)", async () => {
    const { paymentEventSchema } = await import("@/server/payments/events");
    for (const outcome of ["paid", "paid", "failed"] as const) {
      await expect(simulatePaymentAction(ID, outcome)).rejects.toThrow("REDIRECT");
    }
    const ids = mocks.handle.mock.calls.map(([body]) => paymentEventSchema.parse(JSON.parse(body)).id);
    expect(ids).toEqual([`evt_${ID}_paid`, `evt_${ID}_paid`, `evt_${ID}_failed`]);
  });

  it("does nothing when simulated GCash is not the payment provider", async () => {
    mocks.provider.name = "paymongo";
    await expect(simulatePaymentAction(ID, "paid")).rejects.toThrow("REDIRECT:/");
    expect(mocks.findFirst).not.toHaveBeenCalled();
    expect(mocks.handle).not.toHaveBeenCalled();
  });

  it("sends nothing for an order that is no longer pending", async () => {
    mocks.findFirst.mockResolvedValue({ orderNumber: "JCB-20261216-0001", status: "PAID" });
    await expect(simulatePaymentAction(ID, "paid")).rejects.toThrow("REDIRECT:/checkout/result");
    expect(mocks.handle).not.toHaveBeenCalled();
  });
});
