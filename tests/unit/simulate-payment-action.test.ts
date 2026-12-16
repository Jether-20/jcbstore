import { beforeEach, describe, expect, it, vi } from "vitest";

// simulatePaymentAction (US-15) with the session, database and Next.js mocked.
const ID = "sim_019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  findFirst: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/db", () => ({ prisma: { order: { findFirst: mocks.findFirst } } }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { simulatePaymentAction } = await import("@/app/checkout/pay/[checkoutId]/actions");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.findFirst.mockResolvedValue({ orderNumber: "JCB-20261216-0001" });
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
});
