import { describe, expect, it } from "vitest";
import { splitLine } from "@/server/domain/split";

// Money split per order item (docs/04 4.3, BR-05).
describe("splitLine", () => {
  it("matches the docs example: ₱1,000, 5% fee, 10% commission, with referral", () => {
    expect(splitLine(100_000, 500, 1000, true)).toEqual({
      platformFeeCentavos: 5_000,
      commissionCentavos: 10_000,
      merchantEarningCentavos: 85_000,
    });
  });

  it("gives no commission without a valid referral", () => {
    expect(splitLine(100_000, 500, 1000, false)).toEqual({
      platformFeeCentavos: 5_000,
      commissionCentavos: 0,
      merchantEarningCentavos: 95_000,
    });
  });

  it("rounds the fee and commission down; the merchant gets the remainder", () => {
    // 16,599 × 5% = 829.95 → 829; × 12.5% = 2,074.875 → 2,074
    expect(splitLine(16_599, 500, 1250, true)).toEqual({
      platformFeeCentavos: 829,
      commissionCentavos: 2_074,
      merchantEarningCentavos: 13_696,
    });
  });

  it("always adds up to the line total and never goes below zero", () => {
    let seed = 42;
    const random = (max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed % (max + 1);
    };
    for (let i = 0; i < 2_000; i++) {
      const line = 1 + random(99_999_999);
      const fee = random(3_000);
      const rate = random(10_000 - fee);
      const s = splitLine(line, fee, rate, random(1) === 1);
      expect(s.platformFeeCentavos + s.commissionCentavos + s.merchantEarningCentavos).toBe(line);
      expect(Math.min(s.platformFeeCentavos, s.commissionCentavos, s.merchantEarningCentavos)).toBeGreaterThanOrEqual(
        0,
      );
    }
  });
});
