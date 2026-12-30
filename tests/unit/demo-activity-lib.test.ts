// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// The guards of the demo activity seed (TS-13), with the database and the services mocked. The whole
// run was checked against a real database.
const mocks = vi.hoisted(() => ({
  profileFind: vi.fn(),
  profileCreate: vi.fn(),
  clickFind: vi.fn(),
  productFind: vi.fn(),
  orderFind: vi.fn(),
  payoutFind: vi.fn(),
  seedOwner: vi.fn(),
  getPaymentProvider: vi.fn(),
  recordReferralClick: vi.fn(),
  createPendingOrder: vi.fn(),
  handlePaymentWebhook: vi.fn(),
  advanceMerchantOrder: vi.fn(),
  approveItems: vi.fn(),
  getPayoutOverview: vi.fn(),
  requestPayout: vi.fn(),
  markPayoutPaid: vi.fn(),
  getProductsByIds: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    affiliateProfile: { findUnique: mocks.profileFind, create: mocks.profileCreate },
    merchantProfile: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: "brew" }) },
    referralClick: { findMany: mocks.clickFind },
    product: { findMany: mocks.productFind },
    order: { findFirst: mocks.orderFind },
    payout: { findFirst: mocks.payoutFind },
  },
}));
vi.mock("@/lib/products", () => ({ getProductsByIds: mocks.getProductsByIds }));
vi.mock("@/server/payments/provider", () => ({ getPaymentProvider: mocks.getPaymentProvider }));
vi.mock("@/server/services/admin-payouts", () => ({ markPayoutPaid: mocks.markPayoutPaid }));
vi.mock("@/server/services/earnings", () => ({ approveItems: mocks.approveItems }));
vi.mock("@/server/services/merchant-orders", () => ({ advanceMerchantOrder: mocks.advanceMerchantOrder }));
vi.mock("@/server/services/orders", () => ({ createPendingOrder: mocks.createPendingOrder }));
vi.mock("@/server/services/payment-webhook", () => ({
  handlePaymentWebhook: mocks.handlePaymentWebhook,
  webhookSecret: () => "s".repeat(32),
}));
vi.mock("@/server/services/payments", () => ({ startPayment: vi.fn() }));
vi.mock("@/server/services/payouts", () => ({
  getPayoutOverview: mocks.getPayoutOverview,
  requestPayout: mocks.requestPayout,
}));
vi.mock("@/server/services/referrals", () => ({
  ipHash: (ip: string) => ip,
  visitorHash: (ip: string) => ip,
  recordReferralClick: mocks.recordReferralClick,
  referringAffiliateId: vi.fn(),
  signRefCookie: vi.fn(),
}));
vi.mock("../../scripts/seed-lib", () => ({
  newReport: () => ({ created: [], existing: [], skipped: [] }),
  seedOwner: mocks.seedOwner,
}));

const { at, dayZero, runDemoActivity } = await import("../../scripts/demo-activity-lib");
const { CLICKS, ORDERS } = await import("../../scripts/demo-activity-data");

const NOW = new Date("2026-12-30T04:00:00Z"); // noon in Manila
const ZERO = new Date("2026-11-28T16:00:00Z"); // Nov 29, midnight in Manila
const APPROVED_AT = new Date("2026-11-29T01:00:00Z");
const MARIA = { id: "aff", code: "MARIA01", status: "APPROVED", approvedAt: APPROVED_AT };

/** An order that already went as far as its plan, with nothing left to approve. */
const finished = (createdAt: Date) => ({
  id: createdAt.toISOString(),
  orderNumber: "JCB-20261130-0001",
  totalCentavos: 100,
  status: "PAID",
  paymongoCheckoutId: "sim_1",
  merchantOrders: [{ id: "mo", merchantId: "brew", status: "DELIVERED", earning: null, commission: null }],
});

const nothingWritten = () => {
  for (const write of [
    mocks.profileCreate,
    mocks.recordReferralClick,
    mocks.createPendingOrder,
    mocks.handlePaymentWebhook,
    mocks.advanceMerchantOrder,
    mocks.approveItems,
    mocks.requestPayout,
    mocks.markPayoutPaid,
  ])
    expect(write).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  // The state after a complete run.
  mocks.getPaymentProvider.mockReturnValue({ name: "simulated" });
  mocks.productFind.mockImplementation(async ({ where }) =>
    where.slug.in.map((slug: string) => ({ id: `id-${slug}`, slug })),
  );
  mocks.seedOwner.mockImplementation(async (owner: { email: string }) => owner.email);
  mocks.profileFind.mockResolvedValue(MARIA);
  mocks.clickFind.mockResolvedValue(CLICKS.map((c) => ({ createdAt: at(ZERO, c) })));
  mocks.orderFind.mockImplementation(async ({ where }) => finished(where.createdAt));
  mocks.payoutFind.mockResolvedValue({ id: "p", status: "PAID" });
});

describe("demo activity dates", () => {
  it("starts 31 Philippine days before the first run and ends before that day", () => {
    expect(dayZero(NOW)).toEqual(ZERO);
    const last = at(ZERO, { day: 30, hour: 23, minute: 59 });
    expect(last.toISOString()).toBe("2026-12-29T15:59:00.000Z");
  });
});

describe("runDemoActivity", () => {
  it("writes nothing when everything is already there, also weeks later", async () => {
    for (const now of [NOW, new Date("2027-02-15T04:00:00Z")]) {
      const report = await runDemoActivity("password", now);
      expect(report.created).toEqual([]);
      expect(report.skipped).toEqual([]);
    }
    nothingWritten();
  });

  it("adds only the missing clicks, at their own time", async () => {
    mocks.clickFind.mockResolvedValue(CLICKS.slice(1).map((c) => ({ createdAt: at(ZERO, c) })));
    mocks.recordReferralClick.mockResolvedValue({ valid: true, recorded: true });
    const report = await runDemoActivity("password", NOW);
    expect(mocks.recordReferralClick).toHaveBeenCalledTimes(1);
    expect(mocks.recordReferralClick.mock.calls[0][0]).toMatchObject({ code: "MARIA01", now: at(ZERO, CLICKS[0]) });
    expect(report.created).toEqual(["1 referral clicks"]);
  });

  it("stops before writing anything with a real payment provider or without the store seed", async () => {
    mocks.getPaymentProvider.mockReturnValue({ name: "paymongo" });
    await expect(runDemoActivity("password", NOW)).rejects.toThrow("simulated GCash only");
    mocks.getPaymentProvider.mockReturnValue({ name: "simulated" });
    mocks.productFind.mockResolvedValue([]);
    await expect(runDemoActivity("password", NOW)).rejects.toThrow("Run the store seed first");
    expect(mocks.seedOwner).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("stops when someone else registered a demo email", async () => {
    mocks.seedOwner.mockImplementation(async (_o, _p, report: { skipped: string[] }) => {
      report.skipped.push("customer@jcbstore.test: the account exists");
      return null;
    });
    await expect(runDemoActivity("password", NOW)).rejects.toThrow("customer@jcbstore.test");
    nothingWritten();
  });

  it.each([
    ["another code", { ...MARIA, code: "MARIA02" }],
    ["another approval time", { ...MARIA, approvedAt: new Date("2026-11-29T01:00:01Z") }],
    ["a recent approval", { ...MARIA, approvedAt: new Date("2026-12-20T01:00:00Z") }],
    ["a pending application", { ...MARIA, code: null, status: "PENDING", approvedAt: null }],
    ["a suspended profile", { ...MARIA, status: "SUSPENDED" }],
  ])("never uses an affiliate profile it did not make: %s", async (_name, profile) => {
    mocks.profileFind.mockResolvedValue(profile);
    await expect(runDemoActivity("password", NOW)).rejects.toThrow("not the approved MARIA01");
    nothingWritten();
  });

  it("never takes over MARIA01 from another affiliate", async () => {
    mocks.profileFind.mockImplementation(async ({ where }) => (where.code ? { id: "someone" } : null));
    await expect(runDemoActivity("password", NOW)).rejects.toThrow("used by another affiliate");
    nothingWritten();
  });

  it("skips an order that cannot be bought in full", async () => {
    mocks.orderFind.mockResolvedValue(null);
    mocks.getProductsByIds.mockResolvedValue([]);
    const report = await runDemoActivity("password", NOW);
    expect(report.skipped).toHaveLength(ORDERS.length);
    expect(mocks.createPendingOrder).not.toHaveBeenCalled();
  });

  it("stops when a payment is not applied", async () => {
    mocks.orderFind.mockImplementation(async ({ where }) => ({ ...finished(where.createdAt), status: "PENDING" }));
    const { prisma } = await import("@/lib/db");
    Object.assign(prisma.order, {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ paymongoCheckoutId: "sim_1" }),
    });
    mocks.handlePaymentWebhook.mockResolvedValue({ status: 200, result: "ignored" });
    await expect(runDemoActivity("password", NOW)).rejects.toThrow("was ignored");
    expect(mocks.handlePaymentWebhook).toHaveBeenCalledTimes(1);
  });

  it("pays out only the demo amounts: other approved money in the balance skips the payout", async () => {
    mocks.payoutFind.mockResolvedValue(null);
    mocks.getPayoutOverview.mockResolvedValue({ balance: { centavos: 99_999, count: 1 }, hasOpenRequest: false });
    const report = await runDemoActivity("password", NOW);
    expect(report.skipped).toHaveLength(2);
    expect(mocks.requestPayout).not.toHaveBeenCalled();
  });

  it("finishes a payout that was requested but not marked paid", async () => {
    mocks.payoutFind.mockResolvedValue({ id: "p", status: "REQUESTED" });
    mocks.markPayoutPaid.mockResolvedValue({ ok: true });
    await runDemoActivity("password", NOW);
    expect(mocks.requestPayout).not.toHaveBeenCalled();
    expect(mocks.markPayoutPaid.mock.calls.map(([, reference]) => reference)).toEqual([
      "DEMO-BREWHAVEN-0001",
      "DEMO-MARIA01-0001",
    ]);
  });
});
