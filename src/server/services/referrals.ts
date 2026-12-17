import "server-only";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { parseRefCode, philippineDayStart, shouldRecordClick } from "@/server/domain/referral";

/**
 * Who clicked, without storing who: the IP and user agent hashed with REFERRAL_HASH_SALT
 * (NFR-SEC-07). The same visitor gets the same hash, so clicks can be limited and counted.
 */
export function visitorHash(ip: string | null, userAgent: string | null): string {
  const salt = process.env.REFERRAL_HASH_SALT;
  if (!salt) throw new Error("REFERRAL_HASH_SALT is not set");
  return createHmac("sha256", salt)
    .update(`${ip ?? "unknown"}|${userAgent ?? ""}`)
    .digest("hex");
}

export type ClickResult =
  /** The code is not an approved affiliate's: ignored, no cookie. */
  | { valid: false }
  /** Valid: set the cookie. `recorded` is false when a daily limit already applies. */
  | { valid: true; recorded: boolean };

/**
 * A visit with `?ref=CODE` (US-23, docs/04 4.2). Only an APPROVED affiliate's code counts. The
 * click is recorded once per visitor per affiliate per Philippine day (US-26), and at most 20
 * times a day per visitor (US-23); a transaction-scoped lock on the visitor hash keeps parallel
 * requests from passing those limits.
 */
export async function recordReferralClick(input: {
  code: string;
  visitor: string;
  path: string;
  now?: Date;
}): Promise<ClickResult> {
  const affiliate = await prisma.affiliateProfile.findFirst({
    where: { code: input.code, status: "APPROVED" },
    select: { id: true },
  });
  if (!affiliate) return { valid: false };

  const since = philippineDayStart(input.now ?? new Date());
  // A failed write still leaves a valid code: the cookie is set, only this click is not counted.
  const recorded = await prisma
    .$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.visitor}))`;
      const today = await tx.referralClick.findMany({
        where: { visitorHash: input.visitor, createdAt: { gte: since } },
        select: { affiliateId: true },
      });
      if (
        !shouldRecordClick(
          today.map((c) => c.affiliateId),
          affiliate.id,
        )
      )
        return false;
      await tx.referralClick.create({
        data: { affiliateId: affiliate.id, visitorHash: input.visitor, landingPath: input.path },
      });
      return true;
    })
    .catch((error: unknown) => {
      console.error("Referral click not recorded", error instanceof Error ? error.message : error);
      return false;
    });
  return { valid: true, recorded };
}

/**
 * The affiliate a checkout is referred by (US-24, docs/04 4.2): the jcb_ref cookie's code, if it is
 * an approved affiliate's and not the buyer's own. Checked again at payment (BR-10).
 */
export async function referringAffiliateId(rawCode: string | undefined, buyerId: string): Promise<string | null> {
  const code = parseRefCode(rawCode);
  if (!code) return null;
  const affiliate = await prisma.affiliateProfile.findFirst({
    where: { code, status: "APPROVED" },
    select: { id: true, userId: true },
  });
  return affiliate && affiliate.userId !== buyerId ? affiliate.id : null;
}
