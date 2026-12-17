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

// ---------------------------------------------------------------- referral codes (US-21)

const CODE_BASE_MAX = 8;

/**
 * The letters a referral code starts with: the first name in capitals, A–Z only (accents removed),
 * at most 8 letters; `AFF` when nothing is left (e.g. a name in another script).
 */
export function codeBase(firstName: string): string {
  const letters = firstName
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, CODE_BASE_MAX);
  return letters || "AFF";
}

/**
 * The next free code for this base: the lowest free number from 01, two digits at least
 * (`MARIA01`, `MARIA02`, …, `MARIA99`, `MARIA100`). `taken` may hold any codes; only those made of
 * this base and digits count, so `ANABEL01` does not block `ANA01`.
 */
export function nextReferralCode(base: string, taken: Iterable<string>): string {
  const pattern = new RegExp(`^${base}(\\d+)$`);
  const used = new Set<number>();
  for (const code of taken) {
    const match = pattern.exec(code);
    if (match) used.add(Number(match[1]));
  }
  let n = 1;
  while (used.has(n)) n++;
  return `${base}${String(n).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- referral links (US-22)

/**
 * A shareable link: `path` on this site with `?ref=CODE` (FR-AFF-03, FR-AFF-04). `origin` has no
 * trailing slash; `path` starts with "/" ("/" for the store, "/products/[slug]" for a product).
 */
export function referralLink(origin: string, path: string, code: string): string {
  return `${origin}${path}?ref=${encodeURIComponent(code)}`;
}

/** What the affiliate earns when one unit sells: price × rate, rounded down (BR-08, docs/04 4.3). */
export function commissionPerUnit(priceCentavos: number, commissionRateBps: number): number {
  return Math.floor((priceCentavos * commissionRateBps) / 10_000);
}

// ---------------------------------------------------------------- dashboard (US-25)

/**
 * Referred orders ÷ clicks as a percentage with one decimal, e.g. "4.8%"; "0%" with no clicks.
 * Orders can outnumber recorded clicks (a cookie buys more than once), so it may pass 100%.
 */
export function conversionRate(orders: number, clicks: number): string {
  if (clicks <= 0 || orders <= 0) return "0%";
  const tenths = Math.round((orders / clicks) * 1000);
  return `${tenths % 10 === 0 ? tenths / 10 : (tenths / 10).toFixed(1)}%`;
}

/** A commission's merchant order as one line: its first product and "+ N more" (US-25). */
export function productSummary(firstProduct: string | undefined, itemCount: number): string {
  if (!firstProduct) return "—";
  return itemCount > 1 ? `${firstProduct} + ${itemCount - 1} more` : firstProduct;
}

export type EarningTotals = Record<"PENDING" | "APPROVED" | "PAID" | "REVERSED", number>;

/** Commission totals by status from grouped rows; missing statuses are 0. */
export function earningTotals(rows: { status: keyof EarningTotals; amountCentavos: number | null }[]): EarningTotals {
  const totals: EarningTotals = { PENDING: 0, APPROVED: 0, PAID: 0, REVERSED: 0 };
  for (const row of rows) totals[row.status] += row.amountCentavos ?? 0;
  return totals;
}
