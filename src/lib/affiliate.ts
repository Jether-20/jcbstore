import "server-only";
import { randomBytes } from "node:crypto";
import { prisma, type Affiliate, type CommissionStatus } from "@/lib/db";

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
  return (await prisma.affiliate.findUnique({ where: { userId } })) ?? undefined;
}

export async function getActiveAffiliateByCode(code: string): Promise<Affiliate | undefined> {
  if (!isValidCodeFormat(code)) return undefined;
  const row = await prisma.affiliate.findFirst({
    where: { code: { equals: code, mode: "insensitive" }, status: "active" },
  });
  return row ?? undefined;
}

export function isValidCodeFormat(code: string) {
  return /^[A-Za-z0-9_-]{3,20}$/.test(code);
}

/** Generates a readable unique code like "JCB-7K2QX9". */
export async function generateAffiliateCode(): Promise<string> {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (;;) {
    const code = "JCB-" + Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
    const taken = await prisma.affiliate.findUnique({ where: { code }, select: { id: true } });
    if (!taken) return code;
  }
}

export { calculateCommission } from "./commission";

export async function getAffiliateStats(affiliateId: string) {
  const [clicks, sales, byStatus] = await Promise.all([
    prisma.referralClick.count({ where: { affiliateId } }),
    prisma.order.aggregate({
      where: { affiliateId, status: "paid" },
      _count: { _all: true },
      _sum: { totalCents: true },
    }),
    prisma.commission.groupBy({
      by: ["status"],
      where: { affiliateId },
      _sum: { amountCents: true },
    }),
  ]);

  const totals: Record<CommissionStatus, number> = { pending: 0, approved: 0, paid: 0, void: 0 };
  for (const row of byStatus) totals[row.status] = row._sum.amountCents ?? 0;

  const orders = sales._count._all;
  return {
    clicks,
    orders,
    sales: sales._sum.totalCents ?? 0,
    conversionRate: clicks > 0 ? orders / clicks : 0,
    commissions: totals,
  };
}

export async function listAffiliateCommissions(affiliateId: string) {
  const rows = await prisma.commission.findMany({
    where: { affiliateId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      orderId: true,
      amountCents: true,
      status: true,
      createdAt: true,
      order: { select: { totalCents: true } },
    },
  });
  return rows.map(({ order, ...c }) => ({ ...c, orderTotalCents: order.totalCents }));
}
