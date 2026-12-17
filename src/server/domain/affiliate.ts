import { merchantApplyState, type MerchantApplyState, type ProfileStatus } from "@/server/domain/merchant";

/**
 * Who may send an affiliate application (US-20, FR-AFF-01, FR-AFF-02). The same rules as merchants:
 *
 * - ADMIN: never.
 * - No profile: may apply. Customers and merchants alike: a merchant may also be an affiliate.
 * - PENDING, APPROVED or SUSPENDED: may not apply again (one application per user).
 * - REJECTED: may apply again, any number of times; the same profile row is reused.
 */
export type AffiliateApplyState = MerchantApplyState;

export function affiliateApplyState(role: "CUSTOMER" | "ADMIN", profileStatus: ProfileStatus | null) {
  return merchantApplyState(role, profileStatus);
}

export { canApply } from "@/server/domain/merchant";

export type RateRange = { minBps: number; maxBps: number };

/**
 * Commission rates per category for the program page: the lowest and highest rate among the
 * category's visible products, sorted by category name.
 */
export function commissionRanges(products: { category: string; commissionRateBps: number }[]) {
  const ranges = new Map<string, RateRange>();
  for (const { category, commissionRateBps: bps } of products) {
    const range = ranges.get(category);
    if (!range) ranges.set(category, { minBps: bps, maxBps: bps });
    else ranges.set(category, { minBps: Math.min(range.minBps, bps), maxBps: Math.max(range.maxBps, bps) });
  }
  return [...ranges].sort(([a], [b]) => a.localeCompare(b));
}
