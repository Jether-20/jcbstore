// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_ACCOUNTS,
  AFFILIATE_CODE,
  AFFILIATE_PROFILE,
  APPLICANT_PROFILE,
  CLICKS,
  ORDERS,
  PAYOUTS,
  SHIPPING,
  type DemoOrder,
} from "../../scripts/demo-activity-data";
import { MERCHANTS, SETTINGS } from "../../scripts/seed-data";
import { affiliateApplicationSchema } from "@/lib/validation/affiliate";
import { gcashReferenceSchema } from "@/lib/validation/gcash-reference";
import { isFastDelivery } from "@/server/domain/earnings";
import { parseRefCode } from "@/server/domain/referral";
import { splitOrder } from "@/server/domain/split";

// TS-13: the plan must match docs/seed-data.md section 6 and hold under the app's own rules.
const doc = readFileSync(path.join(process.cwd(), "docs/seed-data.md"), "utf8").split("## 6. Demo Activity")[1];
const products = new Map(
  MERCHANTS.flatMap((m) => m.products.map((p) => [p.slug, { ...p, merchant: m.slug }] as const)),
);

const reaches = (o: DemoOrder) => {
  if (o.inPayout) return "Approved, in the payouts";
  if (o.approved) return "Approved";
  if (o.delivered) return "Delivered";
  return o.shipped ? "Shipped" : "To ship";
};

/** What the orders in the payouts pay each merchant and the affiliate, at the seed's prices and rates. */
function payoutTotals() {
  const totals = new Map<string, number>();
  const add = (key: string, amount: number) => totals.set(key, (totals.get(key) ?? 0) + amount);
  for (const [n, order] of ORDERS.entries()) {
    if (!order.inPayout) continue;
    const merchants = [...new Set(order.items.map(([slug]) => products.get(slug)!.merchant))];
    const split = splitOrder({
      platformFeeBps: SETTINGS.platformFeePercent * 100,
      referral: order.referred ? { affiliateId: AFFILIATE_CODE, affiliateUserId: "maria" } : null,
      merchantOrders: merchants.map((merchant) => ({
        id: `${n}-${merchant}`,
        merchantId: merchant,
        merchantUserId: merchant,
        items: order.items
          .filter(([slug]) => products.get(slug)!.merchant === merchant)
          .map(([slug, qty]) => ({
            id: `${n}-${slug}`,
            lineTotalCentavos: products.get(slug)!.price * 100 * qty,
            commissionRateBps: products.get(slug)!.commission * 100,
          })),
      })),
    });
    for (const e of split.earnings) add(e.merchantId, e.amountCentavos);
    for (const c of split.commissions) add(c.affiliateId, c.amountCentavos);
  }
  return totals;
}

describe("demo activity plan (TS-13)", () => {
  it("matches the order table in docs/seed-data.md", () => {
    const rows = doc
      .split("\n")
      .filter((l) => /^\| \d/.test(l))
      .map((l) =>
        l
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim()),
      );
    expect(rows).toEqual(
      ORDERS.map((o) => [
        String(o.day),
        o.referred ? "Yes" : "No",
        o.items.map(([slug, qty]) => `\`${slug}\` × ${qty}`).join(", "),
        reaches(o),
      ]),
    );
  });

  it("has 15 orders in date order, 6 referred, at every stage", () => {
    expect(ORDERS).toHaveLength(15);
    expect(ORDERS.filter((o) => o.referred)).toHaveLength(6);
    expect(ORDERS.map((o) => o.day)).toEqual([...ORDERS.map((o) => o.day)].sort((a, b) => a - b));
    expect(new Set(ORDERS.map(reaches)).size).toBe(5);
  });

  it("takes no more than the seed stock of each product", () => {
    const taken = new Map<string, number>();
    for (const [slug, qty] of ORDERS.flatMap((o) => o.items)) taken.set(slug, (taken.get(slug) ?? 0) + qty);
    for (const [slug, qty] of taken) expect(products.get(slug)?.stock, slug).toBeGreaterThanOrEqual(qty);
  });

  it("finishes every step before the day of the first run, and none is a fast delivery", () => {
    const date = (day: number, hour: number) => new Date(Date.UTC(2026, 0, day, hour));
    for (const o of ORDERS) {
      expect(o.day + (o.approved ?? o.delivered ?? o.shipped ?? 0)).toBeLessThanOrEqual(30);
      if (o.approved) expect(o.approved - o.delivered!).toBeGreaterThan(SETTINGS.returnWindowDays);
      if (o.delivered) {
        expect(isFastDelivery(date(o.day + o.shipped!, o.hour), date(o.day + o.delivered, o.hour))).toBe(false);
      }
      if (o.inPayout) expect(o.day + o.approved!).toBeLessThan(PAYOUTS.requested.day);
    }
  });

  it("gives both payees at least the minimum payout", () => {
    const totals = payoutTotals();
    expect(totals.get(PAYOUTS.merchantSlug)).toBe(150_890);
    expect(totals.get(AFFILIATE_CODE)).toBe(55_860);
    for (const payee of [PAYOUTS.merchantSlug, AFFILIATE_CODE]) {
      expect(totals.get(payee)).toBeGreaterThanOrEqual(SETTINGS.minPayoutPesos * 100);
    }
  });

  it("has 120 clicks, each from its own visitor and at its own time", () => {
    expect(CLICKS).toHaveLength(120);
    expect(new Set(CLICKS.map((c) => c.ip)).size).toBe(120);
    expect(new Set(CLICKS.map((c) => `${c.day} ${c.hour}:${c.minute}`)).size).toBe(120);
    for (const c of CLICKS) {
      expect(c.hour).toBeLessThan(24);
      const slug = c.path.replace("/products/", "");
      if (c.path !== "/") expect(products.has(slug)).toBe(true);
    }
  });

  it("passes the app's validation, with phone numbers that never look like a self-referral", () => {
    for (const profile of [AFFILIATE_PROFILE, APPLICANT_PROFILE]) {
      expect(affiliateApplicationSchema.safeParse({ ...profile, acceptRules: "on" }).success).toBe(true);
    }
    expect(parseRefCode(AFFILIATE_CODE)).toBe(AFFILIATE_CODE);
    for (const reference of [PAYOUTS.merchantReference, PAYOUTS.affiliateReference]) {
      expect(gcashReferenceSchema.parse(reference)).toBe(reference);
    }
    const phones = [
      SHIPPING.shippingPhone,
      AFFILIATE_PROFILE.gcashNumber,
      APPLICANT_PROFILE.gcashNumber,
      ...MERCHANTS.map((m) => m.phone),
    ];
    expect(new Set(phones).size).toBe(phones.length);
  });

  it("uses reserved .test emails and makes no admin", () => {
    const emails = Object.values(ACTIVITY_ACCOUNTS).map((a) => a.email);
    expect(emails).toHaveLength(3);
    for (const email of emails) expect(email).toMatch(/^(customer|maria|juan)@jcbstore\.test$/);
  });
});
