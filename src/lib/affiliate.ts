import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "./db";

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

export type Affiliate = {
  id: number;
  user_id: number;
  code: string;
  status: "active" | "suspended";
  created_at: string;
};

export type CommissionStatus = "pending" | "approved" | "paid" | "void";

export type CommissionRow = {
  id: number;
  order_id: number;
  amount_cents: number;
  order_total_cents: number;
  status: CommissionStatus;
  created_at: string;
};

export function getAffiliateByUserId(userId: number): Affiliate | undefined {
  return getDb().prepare("SELECT * FROM affiliates WHERE user_id = ?").get(userId) as Affiliate | undefined;
}

export function getActiveAffiliateByCode(code: string): Affiliate | undefined {
  return getDb()
    .prepare("SELECT * FROM affiliates WHERE code = ? COLLATE NOCASE AND status = 'active'")
    .get(code) as Affiliate | undefined;
}

export function isValidCodeFormat(code: string) {
  return /^[A-Za-z0-9_-]{3,20}$/.test(code);
}

/** Generates a readable unique code like "JCB-7K2QX9". */
export function generateAffiliateCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const db = getDb();
  for (;;) {
    const bytes = randomBytes(6);
    const code = "JCB-" + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    if (!db.prepare("SELECT 1 FROM affiliates WHERE code = ?").get(code)) return code;
  }
}

/** Commission for a set of order lines: Σ price × qty × product rate. */
export function calculateCommission(lines: { unit_price_cents: number; qty: number; commission_bps: number }[]) {
  return lines.reduce((sum, l) => sum + Math.floor((l.unit_price_cents * l.qty * l.commission_bps) / 10_000), 0);
}

export function getAffiliateStats(affiliateId: number) {
  const db = getDb();
  const clicks = (db.prepare("SELECT COUNT(*) AS n FROM referral_clicks WHERE affiliate_id = ?").get(affiliateId) as { n: number }).n;
  const orders = (
    db.prepare("SELECT COUNT(*) AS n FROM orders WHERE affiliate_id = ? AND status = 'paid'").get(affiliateId) as { n: number }
  ).n;
  const sales = (
    db.prepare("SELECT COALESCE(SUM(total_cents), 0) AS n FROM orders WHERE affiliate_id = ? AND status = 'paid'").get(affiliateId) as {
      n: number;
    }
  ).n;
  const byStatus = db
    .prepare("SELECT status, COALESCE(SUM(amount_cents), 0) AS total FROM commissions WHERE affiliate_id = ? GROUP BY status")
    .all(affiliateId) as { status: CommissionStatus; total: number }[];
  const totals: Record<CommissionStatus, number> = { pending: 0, approved: 0, paid: 0, void: 0 };
  for (const row of byStatus) totals[row.status] = row.total;

  return {
    clicks,
    orders,
    sales,
    conversionRate: clicks > 0 ? orders / clicks : 0,
    commissions: totals,
  };
}

export function listAffiliateCommissions(affiliateId: number): CommissionRow[] {
  return getDb()
    .prepare(
      `SELECT c.id, c.order_id, c.amount_cents, o.total_cents AS order_total_cents, c.status, c.created_at
         FROM commissions c JOIN orders o ON o.id = c.order_id
        WHERE c.affiliate_id = ?
        ORDER BY c.created_at DESC`,
    )
    .all(affiliateId) as CommissionRow[];
}
