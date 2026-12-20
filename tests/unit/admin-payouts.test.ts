import { beforeEach, describe, expect, it, vi } from "vitest";

// US-31: markPayoutPaid, listPayoutsForAdmin and markPaidAction, with the database, session and
// cache mocked. The transaction runs its callback with the same mocked client.
const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  merchantProfile: { findUnique: vi.fn() },
  affiliateProfile: { findUnique: vi.fn() },
  merchantEarning: { aggregate: vi.fn(), updateMany: vi.fn() },
  commission: { aggregate: vi.fn(), updateMany: vi.fn() },
  payout: { update: vi.fn(), findMany: vi.fn() },
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const client = {
    $queryRaw: mocks.queryRaw,
    merchantProfile: mocks.merchantProfile,
    affiliateProfile: mocks.affiliateProfile,
    merchantEarning: mocks.merchantEarning,
    commission: mocks.commission,
    payout: mocks.payout,
  };
  return { prisma: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } };
});
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { listPayoutsForAdmin, markPayoutPaid } = await import("@/server/services/admin-payouts");
const { markPaidAction } = await import("@/app/admin/payouts/actions");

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
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.queryRaw.mockResolvedValue([merchantPayout]);
  mocks.merchantProfile.findUnique.mockResolvedValue({ status: "APPROVED" });
  mocks.affiliateProfile.findUnique.mockResolvedValue({ status: "APPROVED" });
  mocks.merchantEarning.aggregate.mockResolvedValue(totals(80_000, 2));
  mocks.merchantEarning.updateMany.mockResolvedValue({ count: 2 });
  mocks.commission.aggregate.mockResolvedValue(totals(60_000, 3));
  mocks.commission.updateMany.mockResolvedValue({ count: 3 });
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
});

describe("markPayoutPaid (US-31)", () => {
  it("locks the payout, marks its items and the payout paid with the reference and date", async () => {
    expect(await markPayoutPaid(P1, "1234567890123", NOW)).toEqual({
      ok: true,
      amountCentavos: 80_000,
      items: 2,
      payeeType: "MERCHANT",
    });
    const sql = (mocks.queryRaw.mock.calls[0][0] as TemplateStringsArray).join("?");
    expect(sql).toMatch(/FOR UPDATE/);
    expect(mocks.queryRaw.mock.calls[0][1]).toBe(P1);
    expect(mocks.merchantEarning.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { payoutId: P1, status: "APPROVED" } }),
    );
    expect(mocks.merchantEarning.updateMany).toHaveBeenCalledWith({
      where: { payoutId: P1, status: "APPROVED" },
      data: { status: "PAID" },
    });
    expect(mocks.payout.update).toHaveBeenCalledWith({
      where: { id: P1 },
      data: { status: "PAID", reference: "1234567890123", paidAt: NOW },
    });
    expect(mocks.commission.updateMany).not.toHaveBeenCalled();
  });

  it("pays an affiliate's commissions", async () => {
    mocks.queryRaw.mockResolvedValue([
      { ...merchantPayout, payee_type: "AFFILIATE", merchant_id: null, affiliate_id: "a-1", amount_centavos: 60_000 },
    ]);
    expect(await markPayoutPaid(P1, "REF123", NOW)).toMatchObject({ ok: true, items: 3, payeeType: "AFFILIATE" });
    expect(mocks.affiliateProfile.findUnique).toHaveBeenCalledWith({ where: { id: "a-1" }, select: { status: true } });
    expect(mocks.commission.updateMany).toHaveBeenCalled();
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a payout that does not exist", async () => {
    mocks.queryRaw.mockResolvedValue([]);
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("marks a payout paid only once", async () => {
    mocks.queryRaw.mockResolvedValue([{ ...merchantPayout, status: "PAID" }]);
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "ALREADY_PAID" });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses when the payee is no longer approved", async () => {
    mocks.merchantProfile.findUnique.mockResolvedValue({ status: "SUSPENDED" });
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
    mocks.queryRaw.mockResolvedValue([{ ...merchantPayout, amount_centavos: 0 }]);
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "AMOUNT_CHANGED" });
  });

  it("refuses when fewer items changed than were checked", async () => {
    mocks.merchantEarning.updateMany.mockResolvedValue({ count: 1 });
    expect(await markPayoutPaid(P1, "REF123", NOW)).toEqual({ ok: false, reason: "AMOUNT_CHANGED" });
    expect(mocks.payout.update).not.toHaveBeenCalled();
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

  const badReferences = ["", "12345", "x".repeat(31), "1234<script>"];
  it.each(badReferences)("keeps the dialog open with a field error for reference %j", async (reference) => {
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference }));
    expect(state).toEqual({
      referenceError: "Enter the GCash reference number: 6 to 30 letters or digits.",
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
    mocks.queryRaw.mockResolvedValue([{ ...merchantPayout, status: "PAID" }]);
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: "REF123" }));
    expect(state).toEqual({
      error: "This payout was already marked as paid. Refresh to see the current list.",
    });
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"reason":"ALREADY_PAID"'));
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("shows a form error when the database fails", async () => {
    mocks.queryRaw.mockRejectedValue(new Error("down"));
    const state = await markPaidAction(undefined, form({ payoutId: P1, reference: "REF123" }));
    expect(state).toEqual({ error: "Could not mark the payout as paid. Please try again.", reference: "REF123" });
    expect(console.error).toHaveBeenCalled();
  });
});
