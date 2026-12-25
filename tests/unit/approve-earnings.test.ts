import { beforeEach, describe, expect, it, vi } from "vitest";

// US-29: approveItems, listApprovable and approveAction with the database, session and cache mocked.
const mocks = vi.hoisted(() => ({
  earningUpdateMany: vi.fn(),
  commissionUpdateMany: vi.fn(),
  earningFindMany: vi.fn(),
  commissionFindMany: vi.fn(),
  transaction: vi.fn(),
  getSettings: vi.fn(),
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    merchantEarning: { updateMany: mocks.earningUpdateMany, findMany: mocks.earningFindMany },
    commission: { updateMany: mocks.commissionUpdateMany, findMany: mocks.commissionFindMany },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/settings", () => ({ getSettings: mocks.getSettings }));
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { approveItems, listApprovable } = await import("@/server/services/earnings");
const { approveAction } = await import("@/app/admin/earnings/actions");

const E1 = "019b1d2e-3f40-7a00-8000-000000000001";
const C1 = "019b1d2e-3f40-7a00-8000-000000000002";
const NOW = new Date("2026-12-19T03:00:00Z");
const CUTOFF = new Date("2026-12-12T03:00:00Z");
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const approvable = {
  status: "PENDING",
  merchantOrder: { status: "DELIVERED", deliveredAt: { lte: CUTOFF }, order: { status: "PAID" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockResolvedValue({ returnWindowDays: 7 });
  mocks.earningUpdateMany.mockImplementation((args) => ({ kind: "earning", args }));
  mocks.commissionUpdateMany.mockImplementation((args) => ({ kind: "commission", args }));
  mocks.transaction.mockResolvedValue([{ count: 1 }, { count: 1 }]);
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
});

describe("approveItems (US-29)", () => {
  it("approves only items still PENDING, delivered before the window cutoff, of a PAID order", async () => {
    expect(await approveItems({ earningIds: [E1], commissionIds: [C1] }, NOW)).toEqual({
      earnings: 1,
      commissions: 1,
    });
    const data = { status: "APPROVED", approvedAt: NOW };
    expect(mocks.earningUpdateMany).toHaveBeenCalledWith({
      where: { ...approvable, merchant: { status: "APPROVED" }, id: { in: [E1] } },
      data,
    });
    expect(mocks.commissionUpdateMany).toHaveBeenCalledWith({
      where: { ...approvable, affiliate: { status: "APPROVED" }, id: { in: [C1] } },
      data,
    });
    // Both updates run in one transaction.
    expect(mocks.transaction).toHaveBeenCalledWith([
      { kind: "earning", args: expect.anything() },
      { kind: "commission", args: expect.anything() },
    ]);
  });

  it("uses the current return window setting", async () => {
    mocks.getSettings.mockResolvedValue({ returnWindowDays: 14 });
    await approveItems({ earningIds: [E1], commissionIds: [] }, NOW);
    expect(mocks.earningUpdateMany.mock.calls[0][0].where.merchantOrder.deliveredAt).toEqual({
      lte: new Date("2026-12-05T03:00:00Z"),
    });
  });
});

describe("listApprovable (US-29)", () => {
  const mo = (deliveredAt: string, shippedAt: string, orderNumber: string) => ({
    shippedAt: new Date(shippedAt),
    deliveredAt: new Date(deliveredAt),
    merchant: { storeName: "Aling Nena" },
    order: { orderNumber },
  });

  const affiliate = (user: object, gcashNumber = "09170000001") => ({
    code: "MARIA01",
    gcashNumber,
    user: { merchantProfile: null, orders: [], sessions: [], ...user },
  });
  const referred = (merchantOrder: ReturnType<typeof mo>, buyerProfile: { gcashNumber: string } | null = null) => ({
    ...merchantOrder,
    order: {
      ...merchantOrder.order,
      shippingPhone: "09179999999",
      shippingAddress: "123 Rizal St., Cebu City",
      customer: {
        merchantProfile: null,
        affiliateProfile: buyerProfile,
        sessions: [{ ipAddress: "203.0.113.5", userAgent: "Firefox" }],
      },
    },
  });

  it("flags a commission whose buyer looks like the affiliate, without giving out the details (TS-12b)", async () => {
    const commission = (id: string, owner: ReturnType<typeof affiliate>, buyerProfile?: { gcashNumber: string }) => ({
      id,
      amountCentavos: 100,
      affiliate: owner,
      merchantOrder: referred(mo("2026-12-01T00:00:00Z", "2026-11-25T00:00:00Z", "JCB-1"), buyerProfile),
    });
    mocks.earningFindMany.mockResolvedValue([]);
    mocks.commissionFindMany.mockResolvedValue([
      commission("a", affiliate({})),
      commission("b", affiliate({}, "09179999999")),
      commission("c", affiliate({ merchantProfile: { contactNumber: "09179999999", gcashNumber: "09170000002" } })),
      commission(
        "d",
        affiliate({
          orders: [{ shippingPhone: "09170000003", shippingAddress: "123 rizal st, cebu city" }],
          sessions: [{ ipAddress: "203.0.113.5", userAgent: "Firefox" }],
        }),
      ),
      commission("e", affiliate({}), { gcashNumber: "09170000001" }),
    ]);
    const items = await listApprovable(NOW);
    expect(items.map((i) => i.selfReferral)).toEqual([[], ["PHONE"], ["PHONE"], ["ADDRESS", "DEVICE"], ["PHONE"]]);
    // Unpaid orders are free to make, so they must not push the affiliate's real ones off the list.
    const { orders } = mocks.commissionFindMany.mock.calls[0][0].select.affiliate.select.user.select;
    expect(orders.where).toEqual({ paidAt: { not: null } });
    expect(JSON.stringify(items)).not.toMatch(/0917|Rizal|203\.0/i);
  });

  it("merges earnings and commissions, oldest delivery first, and flags fast deliveries", async () => {
    mocks.earningFindMany.mockResolvedValue([
      { id: E1, amountCentavos: 14_111, merchantOrder: mo("2026-12-10T00:00:00Z", "2026-12-09T12:00:00Z", "JCB-2") },
    ]);
    mocks.commissionFindMany.mockResolvedValue([
      {
        id: C1,
        amountCentavos: 1_659,
        affiliate: affiliate({}),
        merchantOrder: referred(mo("2026-12-01T00:00:00Z", "2026-11-25T00:00:00Z", "JCB-1")),
      },
    ]);
    const items = await listApprovable(NOW);
    expect(mocks.earningFindMany.mock.calls[0][0].where).toEqual({ ...approvable, merchant: { status: "APPROVED" } });
    expect(mocks.commissionFindMany.mock.calls[0][0].where).toEqual({
      ...approvable,
      affiliate: { status: "APPROVED" },
    });
    expect(items.map((i) => [i.kind, i.payee, i.orderNumber, i.fastDelivery])).toEqual([
      ["COMMISSION", "MARIA01", "JCB-1", false],
      ["EARNING", "Aling Nena", "JCB-2", true],
    ]);
  });
});

describe("approveAction (US-29)", () => {
  it("approves the listed items and reports the count", async () => {
    expect(await approveAction(undefined, form({ earningIds: E1, commissionIds: C1 }))).toEqual({
      ok: true,
      message: "Approved 2 items.",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/earnings");
  });

  it("counts a repeated id once", async () => {
    mocks.transaction.mockResolvedValue([{ count: 1 }, { count: 0 }]);
    expect(await approveAction(undefined, form({ earningIds: `${E1},${E1}`, commissionIds: "" }))).toEqual({
      ok: true,
      message: "Approved 1 item.",
    });
    expect(mocks.earningUpdateMany.mock.calls[0][0].where.id).toEqual({ in: [E1] });
  });

  it("says how many were skipped because they changed", async () => {
    mocks.transaction.mockResolvedValue([{ count: 1 }, { count: 0 }]);
    expect(await approveAction(undefined, form({ earningIds: E1, commissionIds: C1 }))).toEqual({
      ok: true,
      message: "Approved 1 item. 1 item changed since you opened the page and were skipped.",
    });
  });

  it("checks the admin before anything else", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(approveAction(undefined, form({ earningIds: E1, commissionIds: "" }))).rejects.toThrow("REDIRECT");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("refuses tampered or empty fields", async () => {
    const cases: Record<string, string>[] = [
      { earningIds: "x", commissionIds: "" },
      { earningIds: E1 },
      { earningIds: E1, commissionIds: "", status: "PAID" },
      { earningIds: "", commissionIds: "" },
      {
        earningIds: Array.from(
          { length: 101 },
          (_, i) => `019b1d2e-3f40-7a00-8000-${String(i).padStart(12, "0")}`,
        ).join(","),
        commissionIds: "",
      },
    ];
    for (const fields of cases) {
      expect(await approveAction(undefined, form(fields))).toEqual({ error: expect.any(String) });
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("says nothing was approved when every item moved on", async () => {
    mocks.transaction.mockResolvedValue([{ count: 0 }, { count: 0 }]);
    expect(await approveAction(undefined, form({ earningIds: E1, commissionIds: "" }))).toEqual({
      error: expect.stringContaining("Nothing was approved"),
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
