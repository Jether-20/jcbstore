import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import {
  MAX_CLICKS_PER_IP_DAY,
  isWithinAttribution,
  parseRefCode,
  philippineDayStart,
  shouldRecordClick,
} from "@/server/domain/referral";

/** REFERRAL_HASH_SALT, at least 32 characters: a short salt would let stored hashes be reversed. */
function salt(): string {
  const value = process.env.REFERRAL_HASH_SALT;
  if (!value || value.length < 32) throw new Error("REFERRAL_HASH_SALT is missing or shorter than 32 characters");
  return value;
}

/**
 * Who clicked, without storing who: the IP and user agent hashed with REFERRAL_HASH_SALT
 * (NFR-SEC-07). The same visitor gets the same hash, so clicks can be limited and counted.
 */
export function visitorHash(ip: string | null, userAgent: string | null): string {
  return createHmac("sha256", salt())
    .update(`${ip ?? "unknown"}|${userAgent ?? ""}`)
    .digest("hex");
}

/** The IP alone, hashed the same way (null when unknown), for the per-IP cap. */
export function ipHash(ip: string | null): string | null {
  return ip ? createHmac("sha256", salt()).update(`ip:${ip}`).digest("hex") : null;
}

// The "ref-cookie:" prefix keeps these signatures apart from the visitor and IP hashes.
const refSignature = (payload: string) => createHmac("sha256", salt()).update(`ref-cookie:${payload}`).digest();

/** The jcb_ref cookie value (TS-12b): `CODE.<click time, unix seconds>.<HMAC-SHA256 hex>`. */
export function signRefCookie(code: string, clickedAt: Date): string {
  const payload = `${code}.${Math.floor(clickedAt.getTime() / 1000)}`;
  return `${payload}.${refSignature(payload).toString("hex")}`;
}

/** The code and click time of a cookie this server signed, or null for anything else. */
export function readRefCookie(value: string | undefined): { code: string; clickedAt: Date } | null {
  const match = /^([A-Z0-9]{3,14})\.(\d{1,11})\.([0-9a-f]{64})$/.exec(value ?? "");
  if (!match) return null;
  const [, rawCode, seconds, signature] = match;
  if (!timingSafeEqual(Buffer.from(signature, "hex"), refSignature(`${rawCode}.${seconds}`))) return null;
  const code = parseRefCode(rawCode);
  return code ? { code, clickedAt: new Date(Number(seconds) * 1000) } : null;
}

export type ClickResult =
  /** The code is not an approved affiliate's: ignored, no cookie. */
  | { valid: false }
  /** Valid: set the cookie. `recorded` is false when a limit applies or the click was not saved. */
  | { valid: true; recorded: boolean };

/**
 * A visit with `?ref=CODE` (US-23, docs/04 4.2). Only an APPROVED affiliate's code counts. The
 * click is recorded once per visitor per affiliate per Philippine day (US-26), at most 20 times a
 * day per visitor (US-23) and at most 100 times a day per IP.
 *
 * Parallel clicks from one IP take turns through a transaction-scoped advisory lock on the IP
 * hash. The lock is only tried, never waited for: a click that finds it taken is not recorded, so
 * a burst of requests cannot hold database connections while they queue (the cookie is still set).
 */
export async function recordReferralClick(input: {
  code: string;
  visitor: string;
  ip: string | null;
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
    .$transaction(
      async (tx) => {
        const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`
          SELECT pg_try_advisory_xact_lock(hashtext(${input.ip ?? input.visitor})) AS locked`;
        if (!lock?.locked) return false;
        if (input.ip) {
          const fromIp = await tx.referralClick.count({ where: { ipHash: input.ip, createdAt: { gte: since } } });
          if (fromIp >= MAX_CLICKS_PER_IP_DAY) return false;
        }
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
          data: {
            affiliateId: affiliate.id,
            visitorHash: input.visitor,
            ipHash: input.ip,
            landingPath: input.path,
            createdAt: input.now,
          },
        });
        return true;
      },
      { maxWait: 2_000, timeout: 5_000 },
    )
    .catch((error: unknown) => {
      console.error("Referral click not recorded", error instanceof Error ? error.message : error);
      return false;
    });
  return { valid: true, recorded };
}

/**
 * The affiliate a checkout is referred by (US-24, docs/04 4.2): the jcb_ref cookie's code, if the
 * cookie is signed by this server, was clicked within the current `attributionDays` (BR-04), and the
 * code is an approved affiliate's and not the buyer's own. Checked again at payment (BR-10).
 */
export async function referringAffiliateId(
  cookie: string | undefined,
  buyerId: string,
  now = new Date(),
): Promise<string | null> {
  const click = readRefCookie(cookie);
  if (!click) return null;
  const { attributionDays } = await getSettings();
  if (!isWithinAttribution(click.clickedAt, attributionDays, now)) return null;
  const affiliate = await prisma.affiliateProfile.findFirst({
    where: { code: click.code, status: "APPROVED" },
    select: { id: true, userId: true },
  });
  return affiliate && affiliate.userId !== buyerId ? affiliate.id : null;
}
