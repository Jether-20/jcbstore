import { beforeEach, describe, expect, it, vi } from "vitest";

// US-30: requestPayout, getPayoutOverview and the payout request actions, with the database,
// session and cache mocked. The transaction runs its callback with the same mocked client.
const mocks = vi.hoisted(() => ({
  merchantProfile: { findUnique: vi.fn() },
  affiliateProfile: { findUnique: vi.fn() },
  merchantEarning: { updateMany: vi.fn(), aggregate: vi.fn() },
  commission: { updateMany: vi.fn(), aggregate: vi.fn() },
  payout: { create: vi.fn(), update: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
  setting: { findUniqueOrThrow: vi.fn() },
  requireMerchant: vi.fn(),
  requireAffiliate: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const client = {
    merchantProfile: mocks.merchantProfile,
    affiliateProfile: mocks.affiliateProfile,
    merchantEarning: mocks.merchantEarning,
    commission: mocks.commission,
    payout: mocks.payout,
    setting: mocks.setting,
  };
  return { prisma: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } };
});
vi.mock("@/server/auth/session", () => ({
  requireMerchant: mocks.requireMerchant,
  requireAffiliate: mocks.requireAffiliate,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { getPayoutOverview, requestPayout } = await import("@/server/services/payouts");
const { requestMerchantPayoutAction } = await import("@/app/merchant/payouts/actions");
const { requestAffiliatePayoutAction } = await import("@/app/affiliate/payouts/actions");

const MERCHANT = { type: "MERCHANT", id: "m-1" } as const;
const AFFILIATE = { type: "AFFILIATE", id: "a-1" } as const;
const READY = { status: "APPROVED", payoutId: null };
const totals = (centavos: number | null, count: number) => ({
  _sum: { amountCentavos: centavos },
  _count: { _all: count },
});
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const uniqueViolation = Object.assign(new Error("unique"), { code: "P2002" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const profile = { gcashNumber: "09171234567", status: "APPROVED" };
  mocks.merchantProfile.findUnique.mockResolvedValue(profile);
  mocks.affiliateProfile.findUnique.mockResolvedValue(profile);
  mocks.payout.create.mockResolvedValue({ id: "p-1" });
  mocks.setting.findUniqueOrThrow.mockResolvedValue({ minPayoutCentavos: 50_000 });
  mocks.merchantEarning.updateMany.mockResolvedValue({ count: 2 });
  mocks.commission.updateMany.mockResolvedValue({ count: 3 });
  mocks.merchantEarning.aggregate.mockResolvedValue(totals(80_000, 2));
  mocks.commission.aggregate.mockResolvedValue(totals(62_345, 3));
  mocks.requireMerchant.mockResolvedValue({ user: { id: "u-1" }, merchant: { id: "m-1" } });
  mocks.requireAffiliate.mockResolvedValue({ user: { id: "u-2" }, affiliate: { id: "a-1" } });
});

describe("requestPayout (US-30)", () => {
  it("creates a REQUESTED payout with the GCash number, claims every approved item and saves the sum", async () => {
    const now = new Date("2026-12-20T02:00:00Z");
    expect(await requestPayout(MERCHANT, 80_000, now)).toEqual({
      ok: true,
      payoutId: "p-1",
      amountCentavos: 80_000,
      items: 2,
    });
    expect(mocks.payout.create).toHaveBeenCalledWith({
      data: {
        payeeType: "MERCHANT",
        merchantId: "m-1",
        amountCentavos: 0,
        gcashNumber: "09171234567",
        requestedAt: now,
      },
      select: { id: true },
    });
    expect(mocks.merchantEarning.updateMany).toHaveBeenCalledWith({
      where: { merchantId: "m-1", ...READY },
      data: { payoutId: "p-1" },
    });
    expect(mocks.merchantEarning.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { merchantId: "m-1", payoutId: "p-1" } }),
    );
    expect(mocks.payout.update).toHaveBeenCalledWith({ where: { id: "p-1" }, data: { amountCentavos: 80_000 } });
    expect(mocks.commission.updateMany).not.toHaveBeenCalled();
  });

  it("claims an affiliate's commissions only", async () => {
    expect(await requestPayout(AFFILIATE, 62_345)).toMatchObject({ ok: true, amountCentavos: 62_345, items: 3 });
    expect(mocks.payout.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ payeeType: "AFFILIATE", affiliateId: "a-1" }) }),
    );
    expect(mocks.commission.updateMany).toHaveBeenCalledWith({
      where: { affiliateId: "a-1", ...READY },
      data: { payoutId: "p-1" },
    });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a second open request (partial unique index)", async () => {
    mocks.payout.create.mockRejectedValue(uniqueViolation);
    expect(await requestPayout(MERCHANT, 80_000)).toEqual({ ok: false, reason: "OPEN_REQUEST" });
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("refuses when nothing is approved, and saves nothing", async () => {
    mocks.merchantEarning.updateMany.mockResolvedValue({ count: 0 });
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(null, 0));
    expect(await requestPayout(MERCHANT, 0)).toEqual({ ok: false, reason: "NOTHING_APPROVED" });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses a zero amount", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(0, 2));
    expect(await requestPayout(MERCHANT, 0)).toEqual({ ok: false, reason: "NOTHING_APPROVED" });
  });

  it("refuses when the balance is not the one the payee confirmed", async () => {
    expect(await requestPayout(MERCHANT, 50_000)).toEqual({ ok: false, reason: "BALANCE_CHANGED" });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("refuses a balance below the minimum payout (US-35), and saves nothing", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(49_999, 2));
    expect(await requestPayout(MERCHANT, 49_999)).toEqual({ ok: false, reason: "BELOW_MINIMUM" });
    expect(mocks.setting.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: 1 },
      select: { minPayoutCentavos: true },
    });
    expect(mocks.payout.update).not.toHaveBeenCalled();
  });

  it("accepts a balance exactly at the minimum (US-35)", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(50_000, 2));
    expect(await requestPayout(MERCHANT, 50_000)).toMatchObject({ ok: true, amountCentavos: 50_000 });
  });

  it("uses the minimum from the settings, not a fixed ₱500", async () => {
    mocks.setting.findUniqueOrThrow.mockResolvedValue({ minPayoutCentavos: 100_000 });
    expect(await requestPayout(MERCHANT, 80_000)).toEqual({ ok: false, reason: "BELOW_MINIMUM" });
  });

  it("refuses a payee who is no longer approved", async () => {
    mocks.merchantProfile.findUnique.mockResolvedValue({ gcashNumber: "09171234567", status: "SUSPENDED" });
    expect(await requestPayout(MERCHANT, 80_000)).toEqual({ ok: false, reason: "NOT_ALLOWED" });
    expect(mocks.payout.create).not.toHaveBeenCalled();
  });

  it("passes other database errors on", async () => {
    mocks.payout.create.mockRejectedValue(new Error("down"));
    await expect(requestPayout(MERCHANT, 80_000)).rejects.toThrow("down");
  });
});

describe("getPayoutOverview (US-30)", () => {
  it("reads only the payee's own items and payouts", async () => {
    mocks.commission.aggregate.mockResolvedValue(totals(5_000, 1));
    mocks.payout.findFirst.mockResolvedValue({ id: "p-0" });
    mocks.payout.findMany.mockResolvedValue([]);
    expect(await getPayoutOverview(AFFILIATE)).toEqual({
      gcashNumber: "09171234567",
      balance: { centavos: 5_000, count: 1 },
      minPayoutCentavos: 50_000,
      hasOpenRequest: true,
      payouts: [],
    });
    expect(mocks.commission.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { affiliateId: "a-1", ...READY } }),
    );
    expect(mocks.payout.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { affiliateId: "a-1", status: "REQUESTED" } }),
    );
    expect(mocks.payout.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { affiliateId: "a-1" }, take: 50 }),
    );
  });
});

describe("payout request actions (US-30)", () => {
  it("requests a merchant payout for the signed-in merchant's own profile", async () => {
    const state = await requestMerchantPayoutAction(undefined, form({ expectedCentavos: "80000" }));
    expect(state).toEqual({ ok: true, message: "Payout of ₱800.00 requested. We will send it to your GCash." });
    expect(mocks.requireMerchant).toHaveBeenCalledWith("/merchant/payouts");
    expect(mocks.payout.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ merchantId: "m-1" }) }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/merchant/payouts");
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"event":"payout.requested"'));
  });

  it("requests an affiliate payout for the signed-in affiliate's own profile", async () => {
    const state = await requestAffiliatePayoutAction(undefined, form({ expectedCentavos: "62345" }));
    expect(state).toMatchObject({ ok: true });
    expect(mocks.requireAffiliate).toHaveBeenCalledWith("/affiliate/payouts");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/affiliate/payouts");
  });

  const badForms: [string, Record<string, string>][] = [
    ["missing amount", {}],
    ["negative amount", { expectedCentavos: "-1" }],
    ["decimal amount", { expectedCentavos: "1.5" }],
    ["extra field", { expectedCentavos: "80000", merchantId: "m-2" }],
  ];
  it.each(badForms)("refuses a bad form (%s) without touching the database", async (_name, fields) => {
    const state = await requestMerchantPayoutAction(undefined, form(fields));
    expect(state?.error).toMatch(/balance changed/);
    expect(mocks.payout.create).not.toHaveBeenCalled();
  });

  it("shows why a request was refused", async () => {
    mocks.payout.create.mockRejectedValue(uniqueViolation);
    const state = await requestMerchantPayoutAction(undefined, form({ expectedCentavos: "80000" }));
    expect(state).toEqual({
      error: "You already have a payout request waiting. You can request again after it is paid.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("says why a balance below the minimum was refused (US-35)", async () => {
    mocks.merchantEarning.aggregate.mockResolvedValue(totals(30_000, 1));
    const state = await requestMerchantPayoutAction(undefined, form({ expectedCentavos: "30000" }));
    expect(state?.error).toMatch(/below the minimum payout/);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("shows a form error when the database fails", async () => {
    mocks.payout.create.mockRejectedValue(new Error("down"));
    const state = await requestMerchantPayoutAction(undefined, form({ expectedCentavos: "80000" }));
    expect(state).toEqual({ error: "Could not request the payout. Please try again." });
    expect(console.error).toHaveBeenCalled();
  });
});
