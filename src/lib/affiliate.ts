import "server-only";
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { affiliates, commissions, orders, referralClicks, type Affiliate, type CommissionStatus } from "@/db/schema";

export type { Affiliate, CommissionStatus };

/**
 * Program rules — single tier, NOT multi-level marketing.
 *
 *  - Commission is earned ONLY on product sales made through an affiliate's link.
 *  - There are no downlines: affiliates are never linked to whoever "referred" them,
 *    so there is nothing to earn from recruiting.
 *  - No sign-up fees, no bonuses for bringing in new affiliates.
 *  - Self-referrals earn nothing.
 *  - Last click wins, within the cookie window.
 *  - Refunded orders void their commission.
 */
export const AFFILIATE_RULES = {
  cookieName: "jcb_ref",
  cookieDays: 30,
  holdDays: 14, // refund window before a commission can be approved
  minPayoutCents: 2_000,
} as const;

export async function getAffiliateByUserId(userId: string): Promise<Affiliate | undefined> {
  const [row] = await db.select().from(affiliates).where(eq(affiliates.userId, userId)).limit(1);
  return row;
}

export async function getActiveAffiliateByCode(code: string): Promise<Affiliate | undefined> {
  if (!isValidCodeFormat(code)) return undefined;
  const [row] = await db
    .select()
    .from(affiliates)
    .where(and(sql`upper(${affiliates.code}) = upper(${code})`, eq(affiliates.status, "active")))
    .limit(1);
  return row;
}

export function isValidCodeFormat(code: string) {
  return /^[A-Za-z0-9_-]{3,20}$/.test(code);
}

/** Generates a readable unique code like "JCB-7K2QX9". */
export async function generateAffiliateCode(): Promise<string> {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (;;) {
    const code = "JCB-" + Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
    const [taken] = await db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.code, code)).limit(1);
    if (!taken) return code;
  }
}

export { calculateCommission } from "./commission";

export async function getAffiliateStats(affiliateId: number) {
  const [[clicks], [sales], byStatus] = await Promise.all([
    db.select({ n: count() }).from(referralClicks).where(eq(referralClicks.affiliateId, affiliateId)),
    db
      .select({ n: count(), total: sum(orders.totalCents).mapWith(Number) })
      .from(orders)
      .where(and(eq(orders.affiliateId, affiliateId), eq(orders.status, "paid"))),
    db
      .select({ status: commissions.status, total: sum(commissions.amountCents).mapWith(Number) })
      .from(commissions)
      .where(eq(commissions.affiliateId, affiliateId))
      .groupBy(commissions.status),
  ]);

  const totals: Record<CommissionStatus, number> = { pending: 0, approved: 0, paid: 0, void: 0 };
  for (const row of byStatus) totals[row.status] = row.total ?? 0;

  return {
    clicks: clicks.n,
    orders: sales.n,
    sales: sales.total ?? 0,
    conversionRate: clicks.n > 0 ? sales.n / clicks.n : 0,
    commissions: totals,
  };
}

export function listAffiliateCommissions(affiliateId: number) {
  return db
    .select({
      id: commissions.id,
      orderId: commissions.orderId,
      amountCents: commissions.amountCents,
      orderTotalCents: orders.totalCents,
      status: commissions.status,
      createdAt: commissions.createdAt,
    })
    .from(commissions)
    .innerJoin(orders, eq(orders.id, commissions.orderId))
    .where(eq(commissions.affiliateId, affiliateId))
    .orderBy(desc(commissions.createdAt));
}
