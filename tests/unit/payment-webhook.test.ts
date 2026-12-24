import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@/server/payments/signature";

// handlePaymentWebhook (US-16): the checks before the database. The database part runs in the e2e test.
const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findUnique: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: mocks.transaction,
    webhookEvent: { findUnique: mocks.findUnique },
  },
}));
const { handlePaymentWebhook } = await import("@/server/services/payment-webhook");

const SECRET = "s".repeat(64);
const NOW = new Date("2026-12-16T12:00:00Z");
const event = {
  id: "evt_019b1d2e-3f40",
  type: "payment.paid",
  data: { checkoutId: "sim_x", amountCentavos: 33_000, currency: "PHP" },
  createdAt: NOW.toISOString(),
};
const body = JSON.stringify(event);
const send = () => handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW);

/** The client of the transaction that saves a failure. `stillFailed: false`: another delivery processed the event. */
const recordTx = (status = "PENDING", stillFailed = true) => ({
  webhookEvent: {
    createMany: vi.fn().mockResolvedValue({ count: stillFailed ? 1 : 0 }),
    updateMany: vi.fn().mockResolvedValue({ count: stillFailed ? 1 : 0 }),
  },
  $queryRaw: vi.fn().mockResolvedValue([{ id: "o-1", status }]),
  unappliedPayment: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
  order: { update: vi.fn().mockResolvedValue({}) },
  merchantOrder: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
});
/** The first transaction fails with `err`; the second saves the failure through `tx`. */
const failThenRecord = (err: unknown, tx: ReturnType<typeof recordTx>) =>
  mocks.transaction.mockRejectedValueOnce(err).mockImplementationOnce((fn: (t: unknown) => unknown) => fn(tx));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PAYMENT_WEBHOOK_SECRET", SECRET);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.transaction.mockResolvedValue("processed");
  mocks.findUnique.mockResolvedValue({ status: "PROCESSED" });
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
    const noAmount = { ...event, data: { checkoutId: "sim_x" } };
    const usd = { ...event, data: { ...event.data, currency: "USD" } };
    for (const bad of [
      "not json",
      JSON.stringify({ ...event, type: "payment.refunded" }),
      "{}",
      JSON.stringify(noAmount),
      JSON.stringify(usd),
    ]) {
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
    mocks.transaction.mockRejectedValue(
      Object.assign(new Error("unique"), { code: "P2002", meta: { modelName: "WebhookEvent" } }),
    );
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 200,
      result: "duplicate",
    });
    // The other delivery failed, or cannot be read: 500, so the provider keeps sending it (L2).
    mocks.findUnique.mockResolvedValue({ status: "FAILED" });
    expect(await send()).toEqual({ status: 500, result: "failed" });
    mocks.findUnique.mockRejectedValue(new Error("db down"));
    expect(await send()).toEqual({ status: 500, result: "failed" });
  });

  it("stores any other unique clash as FAILED so it is retried (US-24 security review)", async () => {
    const record = recordTx();
    failThenRecord(
      Object.assign(new Error("unique"), { code: "P2002", meta: { modelName: "MerchantEarning" } }),
      record,
    );
    expect(await send()).toEqual({ status: 500, result: "failed" });
    expect(record.webhookEvent.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: event.id, status: "FAILED", error: "Processing failed" })],
      skipDuplicates: true,
    });
  });

  it("stores a failed event so it can be retried, and records no payment to return", async () => {
    const record = recordTx();
    failThenRecord(new Error("db down"), record);
    expect(await send()).toEqual({ status: 500, result: "failed" });
    expect(record.webhookEvent.createMany).toHaveBeenCalled();
    expect(record.unappliedPayment.createMany).not.toHaveBeenCalled();
  });

  it("never overwrites an event another delivery already processed", async () => {
    const record = recordTx("PAID", false);
    failThenRecord(new Error("timeout"), record);
    expect(await send()).toEqual({ status: 200, result: "duplicate" });
    expect(record.webhookEvent.updateMany).toHaveBeenCalledWith({
      where: { id: event.id, status: "FAILED" },
      data: { error: "Processing failed" },
    });
  });

  it("stores a paid event for an unknown checkout FAILED instead of ignoring it (L1)", async () => {
    const record = recordTx();
    const unknown = {
      webhookEvent: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
      order: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    mocks.transaction
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(unknown))
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(record));
    expect(await send()).toEqual({ status: 500, result: "failed" });
    expect(record.webhookEvent.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ status: "FAILED", error: "No order has this checkout id" })],
      skipDuplicates: true,
    });
    expect(console.error).toHaveBeenCalled();
  });

  it("does not retry a FAILED event that another retry already took", async () => {
    const tx = {
      webhookEvent: {
        findUnique: vi.fn().mockResolvedValue({ status: "FAILED" }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      order: { findUnique: vi.fn(), updateMany: vi.fn() },
    };
    mocks.transaction.mockImplementation((fn: (t: typeof tx) => unknown) => fn(tx));
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 200,
      result: "duplicate",
    });
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });
});

describe("unapplied payments (US-41, FR-ORD-11, security review H1, M1, M2)", () => {
  /** The first transaction reaches confirmPaid for a PENDING order whose amount is wrong. */
  const wrongAmountTx = () => ({
    webhookEvent: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
    order: {
      findUnique: vi.fn().mockResolvedValue({
        id: "o-1",
        customerId: "u-1",
        totalCentavos: 50_000,
        affiliate: null,
        merchantOrders: [],
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  });

  it("records a payment that cannot apply, once per event, and cancels the waiting order", async () => {
    const record = recordTx();
    mocks.transaction
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(wrongAmountTx()))
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(record));
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 200,
      result: "failed",
    });
    expect((record.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join("?")).toMatch(
      /FROM orders WHERE paymongo_checkout_id = \? FOR UPDATE/,
    );
    expect(record.unappliedPayment.createMany).toHaveBeenCalledWith({
      data: [
        {
          eventId: event.id,
          orderId: "o-1",
          amountCentavos: 33_000,
          reason: "WRONG_AMOUNT",
          detail: "Amount paid ₱330.00 is not the order total ₱500.00",
          receivedAt: NOW,
        },
      ],
      skipDuplicates: true,
    });
    // Cancelled, so it can never be paid again or by a retry after a restock (H1).
    expect(record.order.update).toHaveBeenCalledWith({
      where: { id: "o-1" },
      data: { status: "CANCELLED", cancelledAt: NOW },
    });
    expect(record.merchantOrder.updateMany).toHaveBeenCalledWith({
      where: { orderId: "o-1" },
      data: { status: "CANCELLED" },
    });
  });

  it("records it even if the order was cancelled meanwhile, without changing the order (M2)", async () => {
    const record = recordTx("CANCELLED");
    mocks.transaction
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(wrongAmountTx()))
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(record));
    await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW);
    expect(record.unappliedPayment.createMany).toHaveBeenCalled();
    expect(record.order.update).not.toHaveBeenCalled();
  });

  it("answers 500 when the payment cannot be recorded, so the provider sends it again (M2)", async () => {
    mocks.transaction
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(wrongAmountTx()))
      .mockRejectedValueOnce(new Error("db down"));
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 500,
      result: "failed",
    });
  });

  it("records nothing when another delivery applied the same event meanwhile (post-merge review M1)", async () => {
    const record = recordTx("PAID", false);
    mocks.transaction
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(wrongAmountTx()))
      .mockImplementationOnce((fn: (t: unknown) => unknown) => fn(record));
    expect(await send()).toEqual({ status: 200, result: "duplicate" });
    expect(record.unappliedPayment.createMany).not.toHaveBeenCalled();
    expect(record.order.update).not.toHaveBeenCalled();
  });

  it("records a payment for an order no longer waiting for payment (M1)", async () => {
    const tx = {
      ...recordTx("CANCELLED"),
      webhookEvent: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({}),
      },
      order: {
        findUnique: vi.fn().mockResolvedValue({ id: "o-1", totalCentavos: 33_000, merchantOrders: [] }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        update: vi.fn(),
      },
    };
    mocks.transaction.mockImplementation((fn: (t: typeof tx) => unknown) => fn(tx));
    expect(await handlePaymentWebhook(body, signPayload(body, SECRET, NOW), NOW)).toEqual({
      status: 200,
      result: "ignored",
    });
    expect(tx.unappliedPayment.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ eventId: event.id, reason: "ORDER_CLOSED", amountCentavos: 33_000 })],
      skipDuplicates: true,
    });
    expect(tx.order.update).not.toHaveBeenCalled();
  });
});
