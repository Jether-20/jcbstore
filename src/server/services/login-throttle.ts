import "server-only";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  EMAIL_RULE,
  IP_RULE,
  type ThrottleRule,
  type ThrottleState,
  recordFailure,
  refundAttempt,
  reserveAttempt,
  reserveRegistration,
} from "@/server/domain/login-throttle";

/** One counter to check: the hashed key and the rule that applies to it. */
export type ThrottleKey = { key: string; kind: "email" | "ip"; rule: ThrottleRule };

export type LoginGate = { allowed: true; keys: ThrottleKey[] } | { allowed: false; retryAt: Date };

function hmac(value: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(value).digest("hex");
}

/**
 * The client IP. On Vercel, `x-forwarded-for` is set by the platform (a client cannot fake it).
 * Locally the Next.js dev server keeps a client-sent value, which the e2e tests rely on.
 */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || null;
}

/** Hashed keys for this email and IP. No email or IP is stored in plain text. */
export function throttleKeys(email: string, ip: string | null): ThrottleKey[] {
  const keys: ThrottleKey[] = [{ key: `email:${hmac(`email:${email}`)}`, kind: "email", rule: EMAIL_RULE }];
  if (ip) keys.push({ key: `ip:${hmac(`ip:${ip}`)}`, kind: "ip", rule: IP_RULE });
  return keys;
}

const MAX_TRIES = 5;

/**
 * Apply `change` to one counter safely when several logins run at the same time, without a
 * long-held database transaction: read the row, then write only if it still holds the values that
 * were read (compare-and-swap). If another request changed it first, read again and retry.
 * `change` returns the new state, "delete", or "keep" (no write).
 */
async function updateCounter<T>(
  key: string,
  change: (state: ThrottleState | null) => { next: ThrottleState | "delete" | "keep"; result: T },
): Promise<T> {
  for (let i = 0; i < MAX_TRIES; i++) {
    const row = await prisma.loginThrottle.findUnique({
      where: { key },
      select: { attempts: true, windowStart: true, lockedUntil: true },
    });
    const { next, result } = change(row);
    if (next === "keep" || (next === "delete" && !row)) return result;

    let written: number;
    if (!row) {
      // Not there yet: create it, unless another request just did (then retry).
      ({ count: written } = await prisma.loginThrottle.createMany({
        data: [{ key, ...(next as ThrottleState) }],
        skipDuplicates: true,
      }));
    } else {
      const unchanged = { key, attempts: row.attempts, windowStart: row.windowStart, lockedUntil: row.lockedUntil };
      ({ count: written } =
        next === "delete"
          ? await prisma.loginThrottle.deleteMany({ where: unchanged })
          : await prisma.loginThrottle.updateMany({ where: unchanged, data: next }));
    }
    if (written === 1) return result;
  }
  throw new Error("login throttle: too many concurrent updates");
}

/**
 * Count one login attempt for every key, before the password is checked. If any key refuses
 * (locked or at its limit), the attempt is given back on the keys that allowed it.
 */
export async function reserveLogin(keys: ThrottleKey[], now = new Date()): Promise<LoginGate> {
  const results = await Promise.all(
    keys.map((k) =>
      updateCounter(k.key, (state) => {
        const r = reserveAttempt(state, now, k.rule);
        // A refusal changes nothing, except when it starts a new lock.
        const next = r.allowed || r.state !== state ? r.state : "keep";
        return { next, result: r };
      }),
    ),
  );

  const retryTimes = results.flatMap((r) => (r.allowed ? [] : [r.retryAt.getTime()]));
  if (retryTimes.length === 0) return { allowed: true, keys };

  await Promise.all(
    keys
      .filter((_, i) => results[i].allowed)
      .map((k) => updateCounter(k.key, (s) => ({ next: s ? refundAttempt(s) : "keep", result: null }))),
  );
  return { allowed: false, retryAt: new Date(Math.max(...retryTimes)) };
}

/**
 * After the password was checked. Failure: lock any key that used up its attempts.
 * Success: clear the email counter and give back the attempt on the IP counter (not a full reset,
 * so logging in to one's own account cannot be used to reset an attacker's IP counter).
 */
export async function finishLogin(keys: ThrottleKey[], success: boolean, now = new Date()): Promise<void> {
  await Promise.all(
    keys.map((k) =>
      updateCounter(k.key, (state) => {
        if (!state) return { next: "keep", result: null };
        if (!success) {
          const next = recordFailure(state, now, k.rule);
          return { next: next === state ? "keep" : next, result: null };
        }
        return { next: k.kind === "email" ? "delete" : refundAttempt(state), result: null };
      }),
    ),
  );
}

// ---------------------------------------------------------------- registration (TS-09)

export type SignUpGate = { allowed: true } | { allowed: false; retryAt: Date };

const registerKey = (ip: string) => `register:${hmac(`register:${ip}`)}`;

/**
 * Count one new account for this IP before it is created, so many sign-ups sent at the same time
 * cannot pass the limit together. With no IP there is nothing to count (never the case on Vercel).
 */
export async function reserveSignUp(ip: string | null, now = new Date()): Promise<SignUpGate> {
  if (!ip) return { allowed: true };
  return updateCounter<SignUpGate>(registerKey(ip), (state) => {
    const r = reserveRegistration(state, now);
    return r.allowed
      ? { next: r.state, result: { allowed: true } }
      : { next: "keep", result: { allowed: false, retryAt: r.retryAt } };
  });
}

/** No account was created (email already used, or an error): give the place back. */
export async function releaseSignUp(ip: string | null): Promise<void> {
  if (!ip) return;
  await updateCounter(registerKey(ip), (state) => ({ next: state ? refundAttempt(state) : "keep", result: null }));
}
