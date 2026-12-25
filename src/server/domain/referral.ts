// Referral click rules (US-23, docs/04 4.2). Pure functions: no database, no request.

/** The cookie that remembers the last valid referral code and when it was clicked, signed. */
export const REF_COOKIE = "jcb_ref";

/** At most this many recorded clicks per visitor per Philippine day, across all affiliates (US-23). */
export const MAX_CLICKS_PER_VISITOR_DAY = 20;

/**
 * At most this many recorded clicks per IP per Philippine day. The visitor hash includes the user
 * agent, which a script can change on every request; this cap holds whatever it sends. High
 * enough for many people behind one shared network.
 */
export const MAX_CLICKS_PER_IP_DAY = 100;

// Codes are made by nextReferralCode: 1–8 letters, then two or more digits (MARIA01).
const CODE_SHAPE = /^[A-Z]{1,8}\d{2,6}$/;

/** A `?ref=` value as a referral code (uppercased, trimmed), or null when it cannot be one. */
export function parseRefCode(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 32) return null;
  const code = raw.trim().toUpperCase();
  return CODE_SHAPE.test(code) ? code : null;
}

const MAX_PATH = 200;

/**
 * The page a click landed on, kept for the affiliate's stats: an absolute path on this site
 * without its query or hash, at most 200 characters. Anything else becomes "/".
 */
export function landingPath(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  const path = raw.split(/[?#]/)[0];
  // Control characters and backslashes have no place in a path of this site.
  if (/[\u0000-\u001f\u007f\\]/.test(path)) return "/";
  return path.slice(0, MAX_PATH);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A click time may be this far ahead of the server's clock (two servers may differ a little). */
const CLOCK_SKEW_MS = 60 * 1000;

/** Whether a click still counts for attribution (BR-04): at most `attributionDays` ago. */
export function isWithinAttribution(clickedAt: Date, attributionDays: number, now: Date): boolean {
  const age = now.getTime() - clickedAt.getTime();
  return age >= -CLOCK_SKEW_MS && age <= attributionDays * DAY_MS;
}

/** One login of a user, as Better Auth stores it. */
export type Device = { ipAddress: string | null; userAgent: string | null };
export type SelfReferralSignal = "PHONE" | "ADDRESS" | "DEVICE";

/** An address without case, punctuation and extra spaces, so small typing differences still match. */
const addressKey = (address: string) =>
  address
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Signs that the buyer of a referred order is the affiliate with a second account (TS-12b). The
 * same account is refused outright (BR-02); a second one cannot be proven, so these only flag the
 * commission for the admin: a family member or a shared network can match too. A device matches
 * only on both IP and browser.
 */
export function selfReferralSignals(
  buyer: { phones: readonly string[]; address: string; devices: readonly Device[] },
  affiliate: { phones: readonly string[]; addresses: readonly string[]; devices: readonly Device[] },
): SelfReferralSignal[] {
  const signals: SelfReferralSignal[] = [];
  if (buyer.phones.some((phone) => affiliate.phones.includes(phone))) signals.push("PHONE");
  const address = addressKey(buyer.address);
  if (address && affiliate.addresses.some((a) => addressKey(a) === address)) signals.push("ADDRESS");
  const deviceKey = (d: Device) => (d.ipAddress && d.userAgent ? JSON.stringify([d.ipAddress, d.userAgent]) : null);
  const known = new Set(affiliate.devices.map(deviceKey));
  if (buyer.devices.map(deviceKey).some((key) => key !== null && known.has(key))) signals.push("DEVICE");
  return signals;
}
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000; // UTC+8, no daylight saving

/** When the current Philippine day began (midnight in Manila), as a UTC instant. */
export function philippineDayStart(now: Date): Date {
  const local = now.getTime() + MANILA_OFFSET_MS;
  return new Date(local - (local % DAY_MS) - MANILA_OFFSET_MS);
}

/**
 * Whether a click is recorded, given the affiliates of this visitor's clicks recorded today
 * (Philippine day). A visitor counts once per affiliate per day (US-26) and at most 20 times a
 * day across all affiliates (US-23). A click not recorded still updates the cookie.
 */
export function shouldRecordClick(todayAffiliateIds: readonly string[], affiliateId: string): boolean {
  return todayAffiliateIds.length < MAX_CLICKS_PER_VISITOR_DAY && !todayAffiliateIds.includes(affiliateId);
}
