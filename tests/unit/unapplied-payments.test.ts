import { beforeEach, describe, expect, it, vi } from "vitest";

// US-41: recording the return of a payment that could not be applied, and its actions, with the
// database, session and cache mocked. The transaction runs its callback with the same mocked client.
const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
  unappliedPayment: { update: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
  payout: { findFirst: vi.fn() },
  order: { findFirst: vi.fn() },
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const client = {
    $queryRaw: mocks.queryRaw,
    $executeRaw: mocks.executeRaw,
    unappliedPayment: mocks.unappliedPayment,
    payout: mocks.payout,
    order: mocks.order,
  };
  return { prisma: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } };
});
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { checkUnappliedRefund, recordUnappliedRefund } = await import("@/server/services/unapplied-payments");
const { checkUnappliedRefundAction, recordUnappliedRefundAction } = await import("@/app/admin/orders/actions");
const { unappliedPaymentNotice } = await import("@/server/domain/unapplied-payment");

const ID = "019b1d2e-3f40-7a00-8000-0000000000aa";
const NUMBER = "JCB-20261223-0001";
const NOW = new Date("2026-12-23T03:00:00Z");
const BY = { adminId: "admin-1", reference: "REF1234567" };
const SIMULATED = { paymongoCheckoutId: "sim_019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3" };
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
let rows: unknown[];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  rows = [{ amount_centavos: 5_000, refunded_at: null, order_number: NUMBER }];
  mocks.queryRaw.mockImplementation(async () => rows);
  mocks.unappliedPayment.update.mockResolvedValue({});
  mocks.unappliedPayment.findFirst.mockResolvedValue(null);
  mocks.payout.findFirst.mockResolvedValue(null);
  mocks.order.findFirst.mockResolvedValue(null);
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
});

describe("recordUnappliedRefund (US-41)", () => {
  it("locks the payment, then saves the date, admin and reference", async () => {
    expect(await recordUnappliedRefund(ID, BY, NOW)).toEqual({
      ok: true,
      orderNumber: NUMBER,
      amountCentavos: 5_000,
    });
    expect(sqlOf(mocks.queryRaw.mock.calls[0])).toMatch(/FROM unapplied_payments p[\s\S]*FOR UPDATE OF p/);
    expect(mocks.unappliedPayment.update).toHaveBeenCalledWith({
      where: { id: ID },
      data: { refundedAt: NOW, refundedById: "admin-1", refundReference: "REF1234567" },
    });
  });

  it("refuses a missing payment and one already returned (a second admin)", async () => {
    rows = [];
    expect(await recordUnappliedRefund(ID, BY, NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
    rows = [{ amount_centavos: 5_000, refunded_at: NOW, order_number: NUMBER }];
    expect(await recordUnappliedRefund(ID, BY, NOW)).toEqual({ ok: false, reason: "ALREADY_REFUNDED" });
    expect(mocks.unappliedPayment.update).not.toHaveBeenCalled();
  });

  it("refuses a reference saved on a payout, an order refund or another returned payment", async () => {
    for (const table of [mocks.payout, mocks.order, mocks.unappliedPayment]) {
      table.findFirst.mockResolvedValueOnce({ id: "x" });
      expect(await recordUnappliedRefund(ID, BY, NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
    }
    mocks.unappliedPayment.update.mockRejectedValue(
      Object.assign(new Error("unique"), {
        code: "P2002",
        meta: { driverAdapterError: { cause: { constraint: { index: "unapplied_payments_refund_reference_key" } } } },
      }),
    );
    expect(await recordUnappliedRefund(ID, BY, NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
  });

  it("locks the reference before looking for it, so two tables cannot both take it (L4)", async () => {
    await recordUnappliedRefund(ID, BY, NOW);
    expect(sqlOf(mocks.executeRaw.mock.calls[0])).toContain("pg_advisory_xact_lock");
    expect(mocks.executeRaw.mock.calls[0][1]).toBe("REF1234567");
    const lockedAt = mocks.executeRaw.mock.invocationCallOrder[0];
    for (const table of [mocks.payout, mocks.order, mocks.unappliedPayment]) {
      expect(lockedAt).toBeLessThan(table.findFirst.mock.invocationCallOrder[0]);
    }
  });

  it("checks read-only whether the payment still waits", async () => {
    mocks.unappliedPayment.findUnique.mockResolvedValue({ amountCentavos: 5_000, refundedAt: null, order: SIMULATED });
    expect(await checkUnappliedRefund(ID)).toEqual({ ok: true, amountCentavos: 5_000, simulated: true });
    mocks.unappliedPayment.findUnique.mockResolvedValue({ amountCentavos: 5_000, refundedAt: NOW });
    expect(await checkUnappliedRefund(ID)).toEqual({ ok: false, reason: "ALREADY_REFUNDED" });
    mocks.unappliedPayment.findUnique.mockResolvedValue(null);
    expect(await checkUnappliedRefund(ID)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });
});

describe("unapplied payment actions (US-41)", () => {
  it("the check action is for admins and gives the amount to send", async () => {
    mocks.unappliedPayment.findUnique.mockResolvedValue({ amountCentavos: 5_000, refundedAt: null, order: SIMULATED });
    expect(await checkUnappliedRefundAction(ID)).toEqual({ ready: true, amount: "₱50.00", simulated: true });
    // A payment from a real gateway: the admin is told to send the money.
    const real = { amountCentavos: 5_000, refundedAt: null, order: { paymongoCheckoutId: "cs_live_1" } };
    mocks.unappliedPayment.findUnique.mockResolvedValue(real);
    expect(await checkUnappliedRefundAction(ID)).toEqual({ ready: true, amount: "₱50.00", simulated: false });
    expect(await checkUnappliedRefundAction("x' OR 1=1")).toMatchObject({ ready: false });
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(checkUnappliedRefundAction(ID)).rejects.toThrow("REDIRECT");
  });

  it("records, logs and refreshes the affected pages", async () => {
    expect(await recordUnappliedRefundAction(undefined, form({ paymentId: ID, reference: "abc 123 456" }))).toEqual({
      ok: true,
      message: `Refund of ₱50.00 for order ${NUMBER} recorded with GCash reference ABC123456.`,
    });
    const log = JSON.parse((console.info as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(log).toMatchObject({ event: "payment.unapplied_refunded", adminId: "admin-1", reference: "ABC123456" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/orders", "layout");
  });

  it("keeps a bad or reused reference in the dialog and explains a refusal", async () => {
    expect(await recordUnappliedRefundAction(undefined, form({ paymentId: ID, reference: "12" }))).toEqual({
      referenceError: "Enter the GCash reference number: 6 to 30 letters, digits or dashes.",
      reference: "12",
    });
    mocks.payout.findFirst.mockResolvedValueOnce({ id: "p-1" });
    expect(await recordUnappliedRefundAction(undefined, form({ paymentId: ID, reference: "REF1234567" }))).toEqual({
      referenceError: "This reference is already saved on another refund or a payout. Check the GCash receipt.",
      reference: "REF1234567",
    });
    rows = [{ amount_centavos: 5_000, refunded_at: NOW, order_number: NUMBER }];
    const result = await recordUnappliedRefundAction(undefined, form({ paymentId: ID, reference: "REF1234567" }));
    expect(result?.error).toMatch(/already returned by another admin.*keep the GCash receipt/);
  });

  it("refuses extra fields and checks the admin first", async () => {
    expect(
      await recordUnappliedRefundAction(undefined, form({ paymentId: ID, reference: "REF1234567", orderId: "x" })),
    ).toEqual({ error: "This payment no longer exists. Refresh the page." });
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(
      recordUnappliedRefundAction(undefined, form({ paymentId: ID, reference: "REF1234567" })),
    ).rejects.toThrow("REDIRECT");
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });
});

describe("unappliedPaymentNotice (US-41 security review L1)", () => {
  it("tells the buyer why without naming a product, and when it was returned", () => {
    expect(unappliedPaymentNotice({ amountCentavos: 5_000, reason: "WRONG_AMOUNT", refundedAt: null })).toBe(
      "We received your payment of ₱50.00 but could not apply it: the amount paid did not match the order total. Nothing was sold for it. An admin will return ₱50.00 to your GCash; you do not need to do anything.",
    );
    expect(unappliedPaymentNotice({ amountCentavos: 5_000, reason: "STOCK_OUT", refundedAt: NOW })).toMatch(
      /^Your payment of ₱50\.00 could not be applied \(an item ran out of stock\)\. It was returned to your GCash on /,
    );
  });
});
