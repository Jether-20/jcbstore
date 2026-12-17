import { beforeEach, describe, expect, it, vi } from "vitest";
import { deliveredNotBefore, nextStatus, parseOrderTab } from "@/server/domain/fulfillment";

describe("nextStatus (US-27)", () => {
  it("moves forward one step at a time", () => {
    expect(nextStatus("TO_SHIP")).toBe("SHIPPED");
    expect(nextStatus("SHIPPED")).toBe("DELIVERED");
  });

  it("never moves back, skips, or leaves an end status", () => {
    for (const s of ["AWAITING_PAYMENT", "DELIVERED", "REFUNDED", "CANCELLED", "", "to_ship"]) {
      expect(nextStatus(s)).toBeNull();
    }
  });
});

describe("parseOrderTab (US-27)", () => {
  it("reads the tab and defaults to To ship", () => {
    expect(parseOrderTab("shipped")).toBe("SHIPPED");
    expect(parseOrderTab("REFUNDED")).toBe("REFUNDED");
    for (const v of [undefined, "", "cancelled", "awaiting_payment", ["shipped"]])
      expect(parseOrderTab(v)).toBe("TO_SHIP");
  });
});

// advanceMerchantOrder with the database mocked: the conditional update is the whole guard.
const mocks = vi.hoisted(() => ({ updateMany: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { merchantOrder: { updateMany: mocks.updateMany } } }));
const { advanceMerchantOrder } = await import("@/server/services/merchant-orders");

describe("advanceMerchantOrder (US-27)", () => {
  const NOW = new Date("2026-12-19T03:00:00Z");
  beforeEach(() => mocks.updateMany.mockReset().mockResolvedValue({ count: 1 }));

  it("ships only the merchant's own order, still TO_SHIP, of a PAID order, and saves the date", async () => {
    expect(await advanceMerchantOrder("m1", "mo1", "TO_SHIP", NOW)).toBe("SHIPPED");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "mo1", merchantId: "m1", status: "TO_SHIP", order: { status: "PAID" } },
      data: { status: "SHIPPED", shippedAt: NOW },
    });
  });

  it("delivers an order shipped 24+ hours ago and saves the delivered date", async () => {
    expect(await advanceMerchantOrder("m1", "mo1", "SHIPPED", NOW)).toBe("DELIVERED");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: {
        id: "mo1",
        merchantId: "m1",
        status: "SHIPPED",
        order: { status: "PAID" },
        shippedAt: { lte: new Date("2026-12-18T03:00:00Z") },
      },
      data: { status: "DELIVERED", deliveredAt: NOW },
    });
  });

  it("changes nothing when the order moved on, is another store's, or was refunded", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect(await advanceMerchantOrder("m1", "mo1", "TO_SHIP", NOW)).toBeNull();
  });

  it("refuses a status with no next step without touching the database", async () => {
    expect(await advanceMerchantOrder("m1", "mo1", "DELIVERED", NOW)).toBeNull();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});

describe("deliveredNotBefore (US-27 security review)", () => {
  const shipped = new Date("2026-12-19T03:00:00Z");

  it("is 24 hours after shipping while that is still ahead", () => {
    expect(deliveredNotBefore("SHIPPED", shipped, new Date("2026-12-19T20:00:00Z"))).toEqual(
      new Date("2026-12-20T03:00:00Z"),
    );
  });

  it("is null once 24 hours have passed, or when the order is not shipped", () => {
    expect(deliveredNotBefore("SHIPPED", shipped, new Date("2026-12-20T03:00:00Z"))).toBeNull();
    expect(deliveredNotBefore("TO_SHIP", null)).toBeNull();
    expect(deliveredNotBefore("DELIVERED", shipped, new Date("2026-12-19T04:00:00Z"))).toBeNull();
  });
});
