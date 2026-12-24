import { beforeEach, describe, expect, it, vi } from "vitest";

// US-31: markPayoutPaid, listPayoutsForAdmin and markPaidAction, with the database, session and
// cache mocked. The transaction runs its callback with the same mocked client.
const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
  merchantProfile: { findUnique: vi.fn() },
  affiliateProfile: { findUnique: vi.fn() },
  merchantEarning: { aggregate: vi.fn(), updateMany: vi.fn() },
  commission: { aggregate: vi.fn(), updateMany: vi.fn() },
  payout: { update: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  order: { findFirst: vi.fn() },
  unappliedPayment: { findFirst: vi.fn() },
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const client = {
    $queryRaw: mocks.queryRaw,
    $executeRaw: mocks.executeRaw,
    merchantProfile: mocks.merchantProfile,
    affiliateProfile: mocks.affiliateProfile,
    merchantEarning: mocks.merchantEarning,
    commission: mocks.commission,
    payout: mocks.payout,
    order: mocks.order,
    unappliedPayment: mocks.unappliedPayment,
  };
  return { prisma: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } };
});
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { cancelPayout, checkPayout, listPayoutsForAdmin, markPayoutPaid } =
  await import("@/server/services/admin-payouts");
const { cancelPayoutAction, checkPayoutAction, markPaidAction } = await import("@/app/admin/payouts/actions");

const P1 = "019b1d2e-3f40-7a00-8000-000000000001";
const NOW = new Date("2026-12-21T03:00:00Z");
const totals = (centavos: number | null, count: number) => ({
  _sum: { amountCentavos: centavos },
  _count: { _all: count },
});
const merchantPayout = {
  status: "REQUESTED",
  payee_type: "MERCHANT",
  merchant_id: "m-1",
  affiliate_id: null,
  amount_centavos: 80_000,
};
/** The raw queries: the payout row, then the payee's profile status. */
let payoutRows: unknown[];
let profileRows: unknown[];
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  payoutRows = [merchantPayout];
  mocks.order.findFirst.mockResolvedValue(null);
  mocks.payout.findFirst.mockResolvedValue(null);
  mocks.unappliedPayment.findFirst.mockResolvedValue(null);
  profileRows = [{ status: "APPROVED" }];
  mocks.queryRaw.mockImplementation(async (strings: TemplateStringsArray) =>
    strings.join("?").includes("FROM payouts") ? payoutRows : profileRows,
  );
  mocks.merchantEarning.aggregate.mockResolvedValue(totals(80_000, 2));
  mocks.merchantEarning.updateMany.mockResolvedValue({ count: 2 });
  mocks.commission.aggregate.mockResolvedValue(totals(60_000, 3));
  mocks.commission.updateMany.mockResolvedValue({ count: 3 });
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
  mocks.payout.update.mockResolvedValue({});
  mocks.payout.findMany.mockResolvedValue([]);
});

describe("markPayoutPaid (US-31)", () => {
  it("locks the payout, marks its items and the payout paid with the reference and date", async () => {
    expect(await markPayoutPaid(P1, "1234567890123", NOW)).toEqual({
      ok: true,
      amountCentavos: 80_000,
      items: 2,
      payeeType: "MERCHANT",
    });
    // The payout row first (FOR UPDATE), then the payee's profile (FOR SHARE).
    expect(sqlOf(mocks.queryRaw.mock.calls[0])).toMatch(/FROM payouts [^]*FOR UPDATE/);
    expect(mocks.queryRaw.mock.calls[0][1]).toBe(P1);
    expect(sqlOf(mocks.queryRaw.mock.calls[1])).toMatch(/FROM merchant_profiles [^]*FOR SHARE/);
    expect(mocks.queryRaw.mock.calls[1][1]).toBe("m-1");
    // Items of this payout and this payee only.
    expect(mocks.merchantEarning.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { payoutId: P1, merchantId: "m-1", status: "APPROVED" } }),
    );
    expect(mocks.merchantEarning.updateMany).toHaveBeenCalledWith({
      where: { payoutId: P1, merchantId: "m-1", status: "APPROVED" },
      data: { status: "PAID" },
    });
    expect(mocks.payout.update).toHaveBeenCalledWith({
      where: { id: P1 },
      data: { status: "PAID", reference: "1234567890123", paidAt: NOW },
    });
    expect(mocks.commission.updateMany).not.toHaveBeenCalled();
  });

  it("pays an affiliate's commissions", async () => {
    payoutRows = [
      { ...merchantPayout, payee_type: "AFFILIATE", merchant_id: null, affiliate_id: "a-1", amount_centavos: 60_000 },
    ];
    expect(await markPayoutPaid(P1, "REF123", NOW)).toMatchObject({ ok: true, items: 3, payeeType: "AFFILIATE" });
    expect(sqlOf(mocks.queryRaw.mock.calls[1])).toMatch(/FROM affiliate_profiles [^]*FOR SHARE/);
    expect(mocks.queryRaw.mock.calls[1][1]).toBe("a-1");
    expect(mocks.commission.updateMany).toHaveBeenCalledWith({
      where: { payoutId: P1, affiliateId: "a-1", status: "APPROVED" },
      data: { status: "PAID" },
    });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a payout that does not exist", async () => {
    payoutRows = [];
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("marks a payout paid only once", async () => {
    payoutRows = [{ ...merchantPayout, status: "PAID" }];
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "ALREADY_PAID" });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses when the payee is no longer approved", async () => {
    profileRows = [{ status: "SUSPENDED" }];
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "PAYEE_NOT_APPROVED" });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("never pays a reversed item: refuses when not every item is still approved", async () => {
    mocks.merchantEarning.aggregate
      .mockResolvedValueOnce(totals(80_000, 2)) // all items
      .mockResolvedValueOnce(totals(50_000, 1)); // approved ones
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "AMOUNT_CHANGED" });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses when the items no longer add up to the requested amount", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(79_999, 2));
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "AMOUNT_CHANGED" });
  });

  it("refuses a payout with no items", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(null, 0));
    payoutRows = [{ ...merchantPayout, amount_centavos: 0 }];
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "AMOUNT_CHANGED" });
  });

  it("refuses a reference already saved on a returned payment, before saving (US-41)", async () => {
    mocks.unappliedPayment.findFirst.mockResolvedValue({ id: "u-1" });
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
    expect(mocks.unappliedPayment.findFirst).toHaveBeenCalledWith({
      where: { refundReference: "REF123" },
      select: { id: true },
    });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses a reference already saved on a refund, before saving (US-43 security review L2)", async () => {
    mocks.order.findFirst.mockResolvedValue({ id: "o-1" });
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
    expect(mocks.order.findFirst).toHaveBeenCalledWith({ where: { refundReference: "REF123" }, select: { id: true } });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses a reference already saved on another payout (unique index)", async () => {
    mocks.payout.update.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
  });

  it("refuses when fewer items changed than were checked", async () => {
    mocks.merchantEarning.updateMany.mockResolvedValue({ count: 1 });
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "AMOUNT_CHANGED" });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });
});

describe("checkPayout (US-31)", () => {
  it("runs the same checks without locking or changing anything", async () => {
    expect(await checkPayout(P1)).toEqual({ ok: true, amountCentavos: 80_000 });
    for (const call of mocks.queryRaw.mock.calls) expect(sqlOf(call)).not.toMatch(/FOR (UPDATE|SHARE)/);
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("says why a payout is not ready", async () => {
    profileRows = [{ status: "SUSPENDED" }];
    expect(await checkPayout(P1)).toEqual({ ok: false, reason: "PAYEE_NOT_APPROVED" });
  });
});

describe("listPayoutsForAdmin (US-31)", () => {
  it("lists open requests oldest first, then paid ones newest first, with the payee name", async () => {
    const base = { amountCentavos: 50_000, gcashNumber: "09170000000", requestedAt: NOW, merchant: null };
    mocks.payout.findMany
      .mockResolvedValueOnce([
        { ...base, id: "p-1", payeeType: "MERCHANT", merchant: { storeName: "Sweet Crumbs" }, affiliate: null },
      ])
      .mockResolvedValueOnce([
        {
          ...base,
          id: "p-2",
          payeeType: "AFFILIATE",
          affiliate: { code: "MARIA01" },
          reference: "R1",
          paidAt: NOW,
        },
      ]);
    const { open, paid } = await listPayoutsForAdmin();
    expect(open).toEqual([expect.objectContaining({ id: "p-1", payee: "Sweet Crumbs" })]);
    expect(paid).toEqual([expect.objectContaining({ id: "p-2", payee: "MARIA01", reference: "R1" })]);
    expect(mocks.payout.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { status: "REQUESTED" }, orderBy: [{ requestedAt: "asc" }, { id: "asc" }] }),
    );
    expect(mocks.payout.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { status: "PAID" }, orderBy: [{ paidAt: "desc" }, { id: "desc" }], take: 50 }),
    );
  });
});

describe("listPayoutsForAdmin GCash change flag (US-38 security review L1)", () => {
  it("flags an open request made within 7 days of a GCash change, never a paid one", async () => {
    const recent = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000);
    const old = new Date(NOW.getTime() - 8 * 24 * 60 * 60 * 1000);
    const row = (id: string, status: string, gcashChangedAt: Date | null) => ({
      id,
      status,
      payeeType: "MERCHANT",
      amountCentavos: 50_000,
      gcashNumber: "09170000000",
      requestedAt: NOW,
      merchant: { storeName: "Sweet Crumbs", gcashChangedAt },
      affiliate: null,
    });
    mocks.payout.findMany
      .mockResolvedValueOnce([
        row("p-1", "REQUESTED", recent),
        row("p-2", "REQUESTED", old),
        row("p-3", "REQUESTED", null),
      ])
      .mockResolvedValueOnce([{ ...row("p-4", "PAID", recent), reference: "R1", paidAt: NOW }]);
    const { open, paid } = await listPayoutsForAdmin();
    expect(open.map((p) => p.gcashChangedAt)).toEqual([recent, null, null]);
    expect(paid[0].gcashChangedAt).toBeNull();
    expect(mocks.payout.findMany.mock.calls[0][0].select.merchant).toEqual({
      select: { storeName: true, gcashChangedAt: true },
    });
  });
});

describe("markPaidAction (US-31)", () => {
  it("marks the payout paid for an admin, logs it and refreshes the pages", async () => {
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: " 1234 567 890123 " }));
    expect(state).toEqual({ ok: true, message: "Marked ₱800.00 as paid." });
    expect(mocks.requireAdmin).toHaveBeenCalledWith("/admin/payouts");
    expect(mocks.payout.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ reference: "1234567890123" }) }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/payouts");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/merchant", "layout");
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"event":"payout.paid"'));
  });

  it("uppercases the reference so case variants hit the unique index", async () => {
    await markPaidAction(undefined, form({ payoutId: P1, reference: "ref-abc123" }));
    expect(mocks.payout.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ reference: "REF-ABC123" }) }),
    );
  });

  it("keeps the dialog open when the reference is already used", async () => {
    mocks.payout.update.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: "REF123" }));
    expect(state).toEqual({
      referenceError: "This reference is already saved on another payout or a refund. Check the GCash receipt.",
      reference: "REF123",
    });
  });

  const badReferences = ["", "12345", "x".repeat(31), "1234<script>"];
  it.each(badReferences)("keeps the dialog open with a field error for reference %j", async (reference) => {
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference }));
    expect(state).toEqual({
      referenceError: "Enter the GCash reference number: 6 to 30 letters, digits or dashes.",
      reference,
    });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it.each([
    ["a bad id", { payoutId: "not-a-uuid", reference: "REF123" }],
    ["an extra field", { payoutId: P1, reference: "REF123", amountCentavos: "1" }],
  ])("refuses %s without touching the database", async (_name, fields) => {
    const state = await markPaidAction(undefined, form(fields));
    expect(state?.error).toMatch(/no longer exists/);
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("says why it was refused and logs the refusal", async () => {
    payoutRows = [{ ...merchantPayout, status: "PAID" }];
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: "REF123" }));
    expect(state?.error).toBe(
      "This payout was already marked as paid. Refresh to see the current list. It was not marked as paid. If you already sent the money, keep the GCash receipt: this attempt is logged with your reference.",
    );
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"reason":"ALREADY_PAID"'));
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"reference":"REF123"'));
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("shows a form error when the database fails", async () => {
    mocks.queryRaw.mockRejectedValue(new Error("down"));
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: "REF123" }));
    expect(state).toEqual({ error: "Could not mark the payout as paid. Please try again.", reference: "REF123" });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("checkPayoutAction (US-31)", () => {
  it("tells an admin the payout is ready, with the amount", async () => {
    expect(await checkPayoutAction(P1)).toEqual({ ready: true, amount: "₱800.00" });
    expect(mocks.requireAdmin).toHaveBeenCalledWith("/admin/payouts");
  });

  it("tells the admin not to send when the items changed", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(79_999, 2));
    expect(await checkPayoutAction(P1)).toEqual({
      ready: false,
      error: "The items in this payout changed (an order may have been refunded). Do not send this amount.",
    });
  });

  it("refuses a bad id without touching the database", async () => {
    expect(await checkPayoutAction("x")).toMatchObject({ ready: false });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });
});

describe("cancelPayout (US-42)", () => {
  it("locks the payout, releases its unpaid items and cancels it with the date, reason and admin", async () => {
    expect(await cancelPayout(P1, "admin-1", "Payee suspended", NOW)).toEqual({
      ok: true,
      amountCentavos: 80_000,
      released: 2,
      payeeType: "MERCHANT",
    });
    expect(sqlOf(mocks.queryRaw.mock.calls[0])).toContain("FROM payouts WHERE id = ?::uuid FOR UPDATE");
    expect(mocks.merchantEarning.updateMany).toHaveBeenCalledWith({
      where: { payoutId: P1, merchantId: "m-1", status: { not: "PAID" } },
      data: { payoutId: null },
    });
    expect(mocks.payout.update).toHaveBeenCalledWith({
      where: { id: P1 },
      data: { status: "CANCELLED", cancelledAt: NOW, cancelReason: "Payee suspended", cancelledById: "admin-1" },
    });
    expect(mocks.commission.updateMany).not.toHaveBeenCalled();
  });

  it("locks the items in id order before releasing them (security review L1)", async () => {
    await cancelPayout(P1, "admin-1", "Payee suspended", NOW);
    expect(sqlOf(mocks.queryRaw.mock.calls[1])).toContain(
      "SELECT id FROM merchant_earnings WHERE payout_id = ?::uuid ORDER BY id FOR UPDATE",
    );
    expect(mocks.queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
      mocks.merchantEarning.updateMany.mock.invocationCallOrder[0],
    );
    payoutRows = [{ ...merchantPayout, payee_type: "AFFILIATE", merchant_id: null, affiliate_id: "a-1" }];
    await cancelPayout(P1, "admin-1", "Payee suspended", NOW);
    expect(sqlOf(mocks.queryRaw.mock.calls[3])).toContain(
      "FROM commissions WHERE payout_id = ?::uuid ORDER BY id FOR UPDATE",
    );
  });

  it("releases an affiliate's commissions", async () => {
    payoutRows = [{ ...merchantPayout, payee_type: "AFFILIATE", merchant_id: null, affiliate_id: "a-1" }];
    expect(await cancelPayout(P1, "admin-1", "Payee suspended", NOW)).toMatchObject({ ok: true, released: 3 });
    expect(mocks.commission.updateMany).toHaveBeenCalledWith({
      where: { payoutId: P1, affiliateId: "a-1", status: { not: "PAID" } },
      data: { payoutId: null },
    });
  });

  it("cancels only an open request, and changes nothing otherwise", async () => {
    for (const status of ["PAID", "CANCELLED"]) {
      payoutRows = [{ ...merchantPayout, status }];
      expect(await cancelPayout(P1, "admin-1", "Payee suspended", NOW)).toEqual({ ok: false, reason: "NOT_OPEN" });
    }
    payoutRows = [];
    expect(await cancelPayout(P1, "admin-1", "Payee suspended", NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });
});

describe("cancelPayoutAction (US-42)", () => {
  it("cancels for an admin, logs it and refreshes the pages", async () => {
    const state = await cancelPayoutAction(undefined, form({ payoutId: P1, reason: "  Payee   suspended " }));
    expect(state).toEqual({ ok: true, message: "Cancelled the ₱800.00 payout request." });
    expect(mocks.requireAdmin).toHaveBeenCalledWith("/admin/payouts");
    expect(mocks.payout.update.mock.calls[0][0].data).toMatchObject({
      cancelReason: "Payee suspended",
      cancelledById: "admin-1",
    });
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"event":"payout.cancelled"'));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/payouts");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/merchant", "layout");
  });

  it("checks the admin before anything else", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(cancelPayoutAction(undefined, form({ payoutId: P1, reason: "Payee suspended" }))).rejects.toThrow(
      "REDIRECT",
    );
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("asks for a reason of 5 to 200 characters without < or >", async () => {
    for (const reason of ["", "abc", "a".repeat(201), "<script>alert(1)</script>"]) {
      const state = await cancelPayoutAction(undefined, form({ payoutId: P1, reason }));
      expect(state).toEqual({ reasonError: expect.stringContaining("5 to 200"), reason });
    }
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("refuses a bad id or an extra field", async () => {
    for (const fields of <Record<string, string>[]>[
      { payoutId: "nope", reason: "Payee suspended" },
      { payoutId: P1, reason: "Payee suspended", cancelledById: "admin-2" },
    ]) {
      const state = await cancelPayoutAction(undefined, form(fields));
      expect(state?.error).toContain("no longer exists");
    }
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("says when the request is no longer open", async () => {
    payoutRows = [{ ...merchantPayout, status: "PAID" }];
    const state = await cancelPayoutAction(undefined, form({ payoutId: P1, reason: "Payee suspended" }));
    expect(state?.error).toContain("no longer open");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("marking a cancelled request paid (US-42 security review M1)", () => {
  it("says it was cancelled, not paid, and logs it as a payment after a cancel", async () => {
    payoutRows = [{ ...merchantPayout, status: "CANCELLED" }];
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "CANCELLED" });
    expect(await checkPayout(P1)).toEqual({ ok: false, reason: "CANCELLED" });
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: "REF123456" }));
    expect(state?.error).toMatch(/^This request was cancelled by an admin\. Do not send money\./);
    expect(state?.error).not.toContain("already marked as paid");
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"event":"payout.mark_paid_after_cancel"'));
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });
});
