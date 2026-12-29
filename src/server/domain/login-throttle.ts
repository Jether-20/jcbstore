/**
 * Login throttling rules (US-02). Pure functions: no database, no clock (callers pass `now`).
 *
 * Each email and each IP address has its own counter. An attempt is counted BEFORE the password is
 * checked, so many requests sent at the same time cannot all slip past the limit. After `max`
 * attempts in a row fail, the key is locked for `lockMs`. A successful login clears the email
 * counter and gives back the attempt it used on the IP counter.
 */

export type ThrottleState = {
  attempts: number;
  windowStart: Date;
  lockedUntil: Date | null;
};

export type ThrottleRule = {
  /** Failed attempts allowed before the key is locked. */
  max: number;
  /** Attempts older than this no longer count. */
  windowMs: number;
  /** How long a locked key stays locked. */
  lockMs: number;
};

const MINUTE = 60 * 1000;

/** 3 wrong passwords for one email locks that email for 15 minutes (Product Owner decision). */
export const EMAIL_RULE: ThrottleRule = { max: 3, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };

/**
 * One IP address trying many different emails. Higher than the email limit because people on
 * the same network (school, office Wi-Fi) share one IP.
 */
export const IP_RULE: ThrottleRule = { max: 10, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };

export type Reservation =
  { allowed: true; state: ThrottleState } | { allowed: false; state: ThrottleState; retryAt: Date };

function isLocked(state: ThrottleState | null, now: Date): state is ThrottleState & { lockedUntil: Date } {
  return state?.lockedUntil != null && state.lockedUntil > now;
}

/** Count one login attempt, or refuse it if the key is locked or already at the limit. */
export function reserveAttempt(state: ThrottleState | null, now: Date, rule: ThrottleRule): Reservation {
  if (isLocked(state, now)) return { allowed: false, state, retryAt: state.lockedUntil };

  const expired =
    state === null || state.lockedUntil !== null || now.getTime() - state.windowStart.getTime() >= rule.windowMs;
  if (expired) return { allowed: true, state: { attempts: 1, windowStart: now, lockedUntil: null } };

  if (state.attempts >= rule.max) {
    // Only reached when earlier attempts are still running (sent at the same time). Lock now.
    const lockedUntil = new Date(now.getTime() + rule.lockMs);
    return { allowed: false, state: { ...state, lockedUntil }, retryAt: lockedUntil };
  }
  return { allowed: true, state: { ...state, attempts: state.attempts + 1 } };
}

/** One IP address may create this many accounts per hour (TS-09, Product Owner decision). */
export const REGISTER_RULE = { max: 5, windowMs: 60 * MINUTE };

/**
 * Count one new account, or refuse it until the hour that began with the first one is over. A
 * refusal changes nothing, so asking again never makes the wait longer.
 */
export function reserveRegistration(state: ThrottleState | null, now: Date): Reservation {
  const windowEnd = state && new Date(state.windowStart.getTime() + REGISTER_RULE.windowMs);
  if (!state || !windowEnd || windowEnd <= now) {
    return { allowed: true, state: { attempts: 1, windowStart: now, lockedUntil: null } };
  }
  if (state.attempts >= REGISTER_RULE.max) return { allowed: false, state, retryAt: windowEnd };
  return { allowed: true, state: { ...state, attempts: state.attempts + 1 } };
}

/** After a wrong password: lock the key once it has used all its attempts. */
export function recordFailure(state: ThrottleState, now: Date, rule: ThrottleRule): ThrottleState {
  if (state.attempts < rule.max || isLocked(state, now)) return state;
  return { ...state, lockedUntil: new Date(now.getTime() + rule.lockMs) };
}

/** After a correct password: give back the attempt it used (used for the IP counter). */
export function refundAttempt(state: ThrottleState): ThrottleState {
  return { ...state, attempts: Math.max(0, state.attempts - 1) };
}

/** Whole minutes left until `retryAt`, at least 1. */
export function minutesUntil(retryAt: Date, now: Date): number {
  return Math.max(1, Math.ceil((retryAt.getTime() - now.getTime()) / MINUTE));
}
