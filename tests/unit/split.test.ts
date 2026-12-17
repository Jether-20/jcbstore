import { describe, expect, it } from "vitest";
import { splitLine, splitOrder, validReferral, type SplitInput } from "@/server/domain/split";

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

// ---------------------------------------------------------------- whole order (US-24)

describe("validReferral (US-24, BR-10)", () => {
  const referral = { affiliateId: "aff-1", affiliateUserId: "maria", approved: true };

  it("keeps an approved affiliate who is not the buyer", () => {
    expect(validReferral(referral, "juan")).toEqual({ affiliateId: "aff-1", affiliateUserId: "maria" });
  });

  it("drops no referral, a no-longer-approved affiliate and self-referral", () => {
    expect(validReferral(null, "juan")).toBeNull();
    expect(validReferral({ ...referral, approved: false }, "juan")).toBeNull();
    expect(validReferral(referral, "maria")).toBeNull();
  });
});

describe("splitOrder (US-24)", () => {
  const maria = { affiliateId: "aff-1", affiliateUserId: "maria" };
  // Two merchants in one order: Brew Haven (₱1,000 + ₱330) and Sweet Crumbs (₱950).
  const order = (referral: SplitInput["referral"], brewOwner = "brew-owner"): SplitInput => ({
    platformFeeBps: 500,
    referral,
    merchantOrders: [
      {
        id: "mo-brew",
        merchantId: "brew",
        merchantUserId: brewOwner,
        items: [
          { id: "i1", lineTotalCentavos: 100_000, commissionRateBps: 1000 },
          { id: "i2", lineTotalCentavos: 33_000, commissionRateBps: 800 },
        ],
      },
      {
        id: "mo-sweet",
        merchantId: "sweet",
        merchantUserId: "sweet-owner",
        items: [{ id: "i3", lineTotalCentavos: 95_000, commissionRateBps: 1000 }],
      },
    ],
  });

  it("without a referral: fee to the platform, the rest to each merchant, no commissions", () => {
    const split = splitOrder(order(null));
    expect(split.items.map((i) => i.commissionCentavos)).toEqual([0, 0, 0]);
    expect(split.earnings).toEqual([
      { merchantOrderId: "mo-brew", merchantId: "brew", amountCentavos: 95_000 + 31_350 },
      { merchantOrderId: "mo-sweet", merchantId: "sweet", amountCentavos: 90_250 },
    ]);
    expect(split.commissions).toEqual([]);
  });

  it("with a referral: one commission per merchant order (docs/04 4.3 example)", () => {
    const split = splitOrder(order(maria));
    expect(split.items[0]).toEqual({
      id: "i1",
      platformFeeBps: 500,
      commissionRateBps: 1000,
      platformFeeCentavos: 5_000,
      commissionCentavos: 10_000,
      merchantEarningCentavos: 85_000,
    });
    expect(split.commissions).toEqual([
      { merchantOrderId: "mo-brew", affiliateId: "aff-1", amountCentavos: 10_000 + 2_640 },
      { merchantOrderId: "mo-sweet", affiliateId: "aff-1", amountCentavos: 9_500 },
    ]);
    expect(split.earnings.map((e) => e.amountCentavos)).toEqual([85_000 + 28_710, 80_750]);
  });

  it("self-referral (validReferral gives null): no commission", () => {
    const referral = validReferral({ ...maria, approved: true }, "maria");
    expect(splitOrder(order(referral)).commissions).toEqual([]);
  });

  it("no commission on the referring affiliate's own store", () => {
    const split = splitOrder(order(maria, "maria"));
    expect(split.items.filter((i) => i.id !== "i3").every((i) => i.commissionCentavos === 0)).toBe(true);
    expect(split.commissions).toEqual([{ merchantOrderId: "mo-sweet", affiliateId: "aff-1", amountCentavos: 9_500 }]);
  });

  it("rounds down and the parts of every item add up to its total", () => {
    const split = splitOrder({
      platformFeeBps: 333,
      referral: maria,
      merchantOrders: [
        {
          id: "mo",
          merchantId: "m",
          merchantUserId: "owner",
          items: [
            { id: "a", lineTotalCentavos: 199, commissionRateBps: 1250 },
            { id: "b", lineTotalCentavos: 12_345, commissionRateBps: 777 },
          ],
        },
      ],
    });
    // 199 × 3.33% = 6.6267 → 6; 199 × 12.5% = 24.875 → 24; merchant gets 169.
    expect(split.items[0]).toMatchObject({
      platformFeeCentavos: 6,
      commissionCentavos: 24,
      merchantEarningCentavos: 169,
    });
    for (const i of split.items) {
      expect(i.platformFeeCentavos + i.commissionCentavos + i.merchantEarningCentavos).toBe(
        i.id === "a" ? 199 : 12_345,
      );
    }
    const commission = split.items.reduce((s, i) => s + i.commissionCentavos, 0);
    expect(split.commissions[0].amountCentavos).toBe(commission);
  });

  it("creates no commission row when every rate is 0", () => {
    const zero = order(maria);
    for (const mo of zero.merchantOrders) for (const i of mo.items) i.commissionRateBps = 0;
    expect(splitOrder(zero).commissions).toEqual([]);
  });
});
