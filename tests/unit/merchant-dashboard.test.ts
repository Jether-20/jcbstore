import { beforeEach, describe, expect, it, vi } from "vitest";

// US-28: the merchant dashboard numbers and the oldest orders to ship, with the database mocked.
const mocks = vi.hoisted(() => ({
  aggregate: vi.fn(),
  count: vi.fn(),
  findMany: vi.fn(),
  groupBy: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    merchantOrder: { aggregate: mocks.aggregate, count: mocks.count, findMany: mocks.findMany },
    merchantEarning: { groupBy: mocks.groupBy },
  },
}));
const { getMerchantStats, DASHBOARD_TO_SHIP } = await import("@/server/services/merchant-dashboard");
const { listOldestToShip, merchantOrderRows } = await import("@/server/services/merchant-orders");

const M = "m-1";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.aggregate.mockResolvedValue({ _sum: { subtotalCentavos: 842_000 } });
  mocks.count.mockResolvedValue(3);
  mocks.groupBy.mockResolvedValue([
    { status: "PENDING", _sum: { amountCentavos: 510_000 } },
    { status: "APPROVED", _sum: { amountCentavos: 230_000 } },
    { status: "REVERSED", _sum: { amountCentavos: 25_500 } },
  ]);
  mocks.findMany.mockResolvedValue([]);
});

describe("getMerchantStats (US-28)", () => {
  it("sums sales of paid orders only, counts orders to ship, and totals earnings by status", async () => {
    expect(await getMerchantStats(M)).toEqual({
      salesCentavos: 842_000,
      toShip: 3,
      earnings: { PENDING: 510_000, APPROVED: 230_000, PAID: 0, REVERSED: 25_500 },
    });
    // Unpaid, cancelled and refunded orders are left out of sales.
    expect(mocks.aggregate).toHaveBeenCalledWith({
      where: { merchantId: M, status: { in: ["TO_SHIP", "SHIPPED", "DELIVERED"] }, order: { status: "PAID" } },
      _sum: { subtotalCentavos: true },
    });
    expect(mocks.count).toHaveBeenCalledWith({ where: { merchantId: M, status: "TO_SHIP" } });
  });

  it("filters every query on the merchant's own id", async () => {
    await getMerchantStats(M);
    for (const fn of [mocks.aggregate, mocks.count, mocks.groupBy]) {
      expect(fn.mock.calls[0][0].where.merchantId).toBe(M);
    }
  });

  it("shows zero for a new store", async () => {
    mocks.aggregate.mockResolvedValue({ _sum: { subtotalCentavos: null } });
    mocks.count.mockResolvedValue(0);
    mocks.groupBy.mockResolvedValue([]);
    expect(await getMerchantStats(M)).toEqual({
      salesCentavos: 0,
      toShip: 0,
      earnings: { PENDING: 0, APPROVED: 0, PAID: 0, REVERSED: 0 },
    });
  });
});

describe("listOldestToShip (US-28)", () => {
  it("takes the merchant's own TO_SHIP orders, oldest payment first", async () => {
    await listOldestToShip(M, DASHBOARD_TO_SHIP);
    expect(DASHBOARD_TO_SHIP).toBe(5);
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { merchantId: M, status: "TO_SHIP" },
        orderBy: [{ order: { paidAt: "asc" } }, { id: "asc" }],
        take: 5,
      }),
    );
  });
});

describe("merchantOrderRows (US-27, US-28)", () => {
  it("formats a row with the order number, date, customer, item count and subtotal", () => {
    const row = {
      id: "mo-1",
      status: "TO_SHIP" as const,
      subtotalCentavos: 33_000,
      order: { orderNumber: "JCB-20261221-0001", paidAt: null, shippingName: "Juan Dela Cruz" },
      _count: { items: 1 },
    };
    expect(merchantOrderRows([row])).toEqual([
      {
        id: "mo-1",
        href: "/merchant/orders/mo-1",
        orderNumber: "JCB-20261221-0001",
        paid: "—",
        customer: "Juan Dela Cruz",
        items: "1 item",
        subtotal: "₱330.00",
        status: "TO_SHIP",
      },
    ]);
    expect(merchantOrderRows([{ ...row, _count: { items: 2 } }])[0].items).toBe("2 items");
  });
});
