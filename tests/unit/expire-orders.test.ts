import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), updateOrders: vi.fn(), updateMerchantOrders: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const client = {
    $queryRaw: mocks.findMany,
    order: { updateManyAndReturn: mocks.updateOrders },
    merchantOrder: { updateMany: mocks.updateMerchantOrders },
  };
  return { prisma: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } };
});
const { expireUnpaidOrders } = await import("@/server/services/expire-orders");

const NOW = new Date("2026-12-26T03:00:00Z");
const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o-${i}` }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("expireUnpaidOrders (TS-12b)", () => {
  it("cancels only orders still PENDING after 24 hours, with their merchant orders", async () => {
    mocks.findMany.mockResolvedValue(ids(2));
    // o-1 was paid between the read and the update, so it is not returned.
    mocks.updateOrders.mockResolvedValue([{ id: "o-0" }]);
    expect(await expireUnpaidOrders(NOW)).toBe(1);
    expect(mocks.findMany.mock.calls[0][1]).toEqual(new Date("2026-12-25T03:00:00Z"));
    expect(mocks.updateOrders).toHaveBeenCalledWith({
      where: { id: { in: ["o-0", "o-1"] }, status: "PENDING" },
      data: { status: "CANCELLED", cancelledAt: NOW },
      select: { id: true },
    });
    expect(mocks.updateMerchantOrders).toHaveBeenCalledWith({
      where: { orderId: { in: ["o-0"] } },
      data: { status: "CANCELLED" },
    });
  });

  it("goes on in batches and stops when none are left", async () => {
    mocks.findMany.mockResolvedValueOnce(ids(100)).mockResolvedValueOnce(ids(3));
    mocks.updateOrders.mockImplementation(async ({ where }) => where.id.in.map((id: string) => ({ id })));
    expect(await expireUnpaidOrders(NOW)).toBe(103);
    expect(mocks.findMany).toHaveBeenCalledTimes(2);
  });

  it("changes nothing when there are none", async () => {
    mocks.findMany.mockResolvedValue([]);
    expect(await expireUnpaidOrders(NOW)).toBe(0);
    expect(mocks.updateOrders).not.toHaveBeenCalled();
  });
});
