import "server-only";
import { randomBytes } from "node:crypto";
import { prisma, type Affiliate } from "@/lib/db";

export type { Affiliate };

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

/** Link clicks. Referred orders and commissions return with the affiliate stories (US-24, US-25). */
export async function getAffiliateStats(affiliateId: string) {
  const clicks = await prisma.referralClick.count({ where: { affiliateId } });
  return { clicks };
}
