import { beforeEach, describe, expect, it, vi } from "vitest";

// US-36: the admin dashboard totals, with the database mocked.
const mocks = vi.hoisted(() => ({
  orderAggregate: vi.fn(),
  itemAggregate: vi.fn(),
  merchantCount: vi.fn(),
  affiliateCount: vi.fn(),
  earningAggregate: vi.fn(),
  commissionAggregate: vi.fn(),
  payoutAggregate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    order: { aggregate: mocks.orderAggregate },
    orderItem: { aggregate: mocks.itemAggregate },
    merchantProfile: { count: mocks.merchantCount },
    affiliateProfile: { count: mocks.affiliateCount },
    merchantEarning: { aggregate: mocks.earningAggregate },
    commission: { aggregate: mocks.commissionAggregate },
    payout: { aggregate: mocks.payoutAggregate },
  },
}));
const { getAdminStats } = await import("@/server/services/admin-dashboard");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.orderAggregate.mockResolvedValue({ _sum: { totalCentavos: 1_250_000 }, _count: 12 });
  mocks.itemAggregate.mockResolvedValue({ _sum: { platformFeeCentavos: 62_500 } });
  mocks.merchantCount.mockResolvedValue(4);
  mocks.affiliateCount.mockResolvedValue(3);
  mocks.earningAggregate.mockResolvedValue({ _sum: { amountCentavos: 510_000 } });
  mocks.commissionAggregate.mockResolvedValue({ _sum: { amountCentavos: 60_000 } });
  mocks.payoutAggregate.mockResolvedValue({ _sum: { amountCentavos: 300_000 }, _count: 2 });
});

describe("getAdminStats (US-36)", () => {
  it("returns every total", async () => {
    expect(await getAdminStats()).toEqual({
      salesCentavos: 1_250_000,
      paidOrders: 12,
      platformFeesCentavos: 62_500,
      approvedMerchants: 4,
      approvedAffiliates: 3,
      owedCentavos: 570_000,
      owedToMerchantsCentavos: 510_000,
      owedToAffiliatesCentavos: 60_000,
      openPayoutRequests: 2,
      openPayoutCentavos: 300_000,
    });
  });

  it("counts sales and fees of PAID orders only, so refunded and unpaid orders are left out", async () => {
    await getAdminStats();
    expect(mocks.orderAggregate).toHaveBeenCalledWith({
      where: { status: "PAID" },
      _sum: { totalCentavos: true },
      _count: true,
    });
    expect(mocks.itemAggregate).toHaveBeenCalledWith({
      where: { merchantOrder: { order: { status: "PAID" } } },
      _sum: { platformFeeCentavos: true },
    });
  });

  it("counts approved members, approved unpaid money and open payout requests", async () => {
    await getAdminStats();
    expect(mocks.merchantCount).toHaveBeenCalledWith({ where: { status: "APPROVED" } });
    expect(mocks.affiliateCount).toHaveBeenCalledWith({ where: { status: "APPROVED" } });
    for (const fn of [mocks.earningAggregate, mocks.commissionAggregate]) {
      expect(fn).toHaveBeenCalledWith({ where: { status: "APPROVED" }, _sum: { amountCentavos: true } });
    }
    expect(mocks.payoutAggregate).toHaveBeenCalledWith({
      where: { status: "REQUESTED" },
      _sum: { amountCentavos: true },
      _count: true,
    });
  });

  it("shows zero on an empty platform", async () => {
    mocks.orderAggregate.mockResolvedValue({ _sum: { totalCentavos: null }, _count: 0 });
    mocks.itemAggregate.mockResolvedValue({ _sum: { platformFeeCentavos: null } });
    mocks.merchantCount.mockResolvedValue(0);
    mocks.affiliateCount.mockResolvedValue(0);
    mocks.earningAggregate.mockResolvedValue({ _sum: { amountCentavos: null } });
    mocks.commissionAggregate.mockResolvedValue({ _sum: { amountCentavos: null } });
    mocks.payoutAggregate.mockResolvedValue({ _sum: { amountCentavos: null }, _count: 0 });
    expect(await getAdminStats()).toMatchObject({
      salesCentavos: 0,
      paidOrders: 0,
      platformFeesCentavos: 0,
      owedCentavos: 0,
      openPayoutRequests: 0,
      openPayoutCentavos: 0,
    });
  });
});
