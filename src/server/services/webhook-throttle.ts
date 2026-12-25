import "server-only";

/** Refused webhook requests allowed per IP per minute before the rest get 429 (TS-12b). */
export const MAX_REJECTED_PER_MINUTE = 20;

const WINDOW_MS = 60 * 1000;
/** Keeps memory small under a flood from many addresses. */
const MAX_IPS = 10_000;

let windowStart = 0;
const rejected = new Map<string, number>();

function currentWindow(now: number) {
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now;
    rejected.clear();
  }
}

/**
 * Whether this IP sent too many refused webhook requests in the current minute. Only requests with a
 * bad signature or a body that is too big count, so a real payment provider is never slowed down however many payments
 * it reports. Kept in memory, per server instance: a refused request costs no database work, and
 * counting it in the database would cost more than refusing it.
 */
export function isWebhookBlocked(ip: string | null, now = Date.now()): boolean {
  currentWindow(now);
  return ip !== null && (rejected.get(ip) ?? 0) >= MAX_REJECTED_PER_MINUTE;
}

/** Counts one refused request of this IP. */
export function countRejectedWebhook(ip: string | null, now = Date.now()): void {
  currentWindow(now);
  if (ip === null || (!rejected.has(ip) && rejected.size >= MAX_IPS)) return;
  rejected.set(ip, (rejected.get(ip) ?? 0) + 1);
}
