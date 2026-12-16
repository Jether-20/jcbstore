import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@/server/payments/signature";

// handlePaymentWebhook (US-16): the checks before the database. The database part runs in the e2e test.
const mocks = vi.hoisted(() => ({ transaction: vi.fn(), upsert: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: { $transaction: mocks.transaction, webhookEvent: { upsert: mocks.upsert } },
}));
const { handlePaymentWebhook } = await import("@/server/services/payment-webhook");

const SECRET = "s".repeat(64);
const NOW = new Date("2026-12-16T12:00:00Z");
const event = {
  id: "evt_019b1d2e-3f40",
  type: "payment.paid",
  data: { checkoutId: "sim_x" },
  createdAt: NOW.toISOString(),
};
const body = JSON.stringify(event);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PAYMENT_WEBHOOK_SECRET", SECRET);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.transaction.mockResolvedValue("processed");
  mocks.upsert.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

describe("handlePaymentWebhook", () => {
  it("processes a correctly signed event", async () => {
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 200,
      result: "processed",
    });
  });

  it("rejects and logs a bad signature without touching the database", async () => {
    const result = await handlePaymentWebhook(body, signPayload(body, "x".repeat(64), NOW), NOW);
    expect(result).toEqual({ status: 401, result: "rejected" });
    expect(console.warn).toHaveBeenCalledWith("payment webhook rejected: signature mismatch");
    expect(await handlePaymentWebhook(body, null, NOW)).toEqual({ status: 401, result: "rejected" });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a signed body that is not a payment event", async () => {
    for (const bad of ["not json", JSON.stringify({ ...event, type: "payment.refunded" }), "{}"]) {
      expect(await handlePaymentWebhook(bad, signPayload(bad, SECRET, NOW), NOW)).toEqual({
        status: 400,
        result: "rejected",
      });
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("fails closed without a secret", async () => {
    vi.stubEnv("PAYMENT_WEBHOOK_SECRET", "");
    expect(await handlePaymentWebhook(body, signPayload(body, "", NOW), NOW)).toEqual({
      status: 500,
      result: "failed",
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("treats a second delivery stored at the same time as a duplicate", async () => {
    mocks.transaction.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 200,
      result: "duplicate",
    });
  });

  it("stores a failed event so it can be retried", async () => {
    mocks.transaction.mockRejectedValue(new Error("db down"));
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 500,
      result: "failed",
    });
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ id: event.id, status: "FAILED" }) }),
    );
  });
});
