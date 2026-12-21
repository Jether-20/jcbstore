import { describe, expect, it } from "vitest";
import { ORDER_NUMBER_PATTERN } from "@/server/domain/checkout";
import { isInOpenPayout, refundEffect, type RefundItem } from "@/server/domain/refund";

// US-32: the pure refund rules shared by the refund transaction and the admin order page.
const item = (status: RefundItem["status"], amountCentavos = 10_000, payoutId: string | null = null): RefundItem => ({
  status,
  payoutId,
  amountCentavos,
});

describe("isInOpenPayout (US-32)", () => {
  it("is true for an item claimed by a payout that is not paid yet", () => {
    expect(isInOpenPayout(item("APPROVED", 10_000, "p-1"))).toBe(true);
  });

  it("is false for a paid item or one no payout has claimed", () => {
    expect(isInOpenPayout(item("PAID", 10_000, "p-1"))).toBe(false);
    expect(isInOpenPayout(item("APPROVED"))).toBe(false);
    expect(isInOpenPayout(item("PENDING"))).toBe(false);
  });
});

describe("refundEffect (US-32)", () => {
  it("reverses pending and approved items and keeps paid ones as a warning", () => {
    expect(
      refundEffect([item("PENDING"), item("APPROVED", 5_000), item("PAID", 30_000, "p-1"), item("PAID", 2_500, "p-2")]),
    ).toEqual({ blocked: false, reversed: 2, paidItems: 2, paidCentavos: 32_500 });
  });

  it("is blocked while any item is in a requested payout", () => {
    expect(refundEffect([item("PENDING"), item("APPROVED", 5_000, "p-1")]).blocked).toBe(true);
  });

  it("handles an order without earnings or commissions", () => {
    expect(refundEffect([])).toEqual({ blocked: false, reversed: 0, paidItems: 0, paidCentavos: 0 });
  });
});

describe("ORDER_NUMBER_PATTERN (US-32)", () => {
  it("accepts order numbers with 4 or 5 counter digits", () => {
    expect(ORDER_NUMBER_PATTERN.test("JCB-20261218-0001")).toBe(true);
    expect(ORDER_NUMBER_PATTERN.test("JCB-20261218-10000")).toBe(true);
  });

  it("refuses anything else", () => {
    for (const value of ["", "JCB-2026121-0001", "jcb-20261218-0001", "JCB-20261218-1", "JCB-20261218-0001 OR 1=1"]) {
      expect(ORDER_NUMBER_PATTERN.test(value)).toBe(false);
    }
  });
});
