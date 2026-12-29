import { describe, expect, it } from "vitest";
import {
  EMAIL_RULE,
  IP_RULE,
  minutesUntil,
  recordFailure,
  refundAttempt,
  REGISTER_RULE,
  reserveAttempt,
  reserveRegistration,
  type ThrottleState,
} from "@/server/domain/login-throttle";

const MIN = 60 * 1000;
const t0 = new Date("2026-12-11T10:00:00Z");
const at = (ms: number) => new Date(t0.getTime() + ms);

/** Run one failed login (reserve + recordFailure) and return the new state. */
function fail(state: ThrottleState | null, now: Date) {
  const r = reserveAttempt(state, now, EMAIL_RULE);
  if (!r.allowed) throw new Error("expected the attempt to be allowed");
  return recordFailure(r.state, now, EMAIL_RULE);
}

describe("login throttle (US-02)", () => {
  it("uses 3 attempts per email and 10 per IP, with a 15-minute lock", () => {
    expect(EMAIL_RULE).toEqual({ max: 3, windowMs: 15 * MIN, lockMs: 15 * MIN });
    expect(IP_RULE.max).toBe(10);
    expect(IP_RULE.lockMs).toBe(15 * MIN);
  });

  it("starts a new counter on the first attempt", () => {
    const r = reserveAttempt(null, t0, EMAIL_RULE);
    expect(r).toEqual({ allowed: true, state: { attempts: 1, windowStart: t0, lockedUntil: null } });
  });

  it("allows 3 wrong passwords, then locks for 15 minutes", () => {
    let s = fail(null, t0);
    s = fail(s, at(1 * MIN));
    expect(s.lockedUntil).toBeNull();
    s = fail(s, at(2 * MIN));
    expect(s.lockedUntil).toEqual(at(17 * MIN));

    const fourth = reserveAttempt(s, at(3 * MIN), EMAIL_RULE);
    expect(fourth).toMatchObject({ allowed: false, retryAt: at(17 * MIN) });
  });

  it("refuses even the right password while locked, and allows again after the lock ends", () => {
    let s = fail(fail(fail(null, t0), t0), t0);
    expect(reserveAttempt(s, at(15 * MIN - 1), EMAIL_RULE).allowed).toBe(false);

    const after = reserveAttempt(s, at(15 * MIN), EMAIL_RULE);
    expect(after).toEqual({ allowed: true, state: { attempts: 1, windowStart: at(15 * MIN), lockedUntil: null } });
    s = after.state;
    expect(recordFailure(s, at(15 * MIN), EMAIL_RULE).lockedUntil).toBeNull();
  });

  it("forgets attempts older than 15 minutes", () => {
    const s = fail(fail(null, t0), at(1 * MIN));
    const r = reserveAttempt(s, at(16 * MIN), EMAIL_RULE);
    expect(r).toEqual({ allowed: true, state: { attempts: 1, windowStart: at(16 * MIN), lockedUntil: null } });
  });

  it("refuses and locks when attempts sent at the same time go over the limit", () => {
    // Three attempts reserved, none finished yet: the fourth is refused immediately.
    let s: ThrottleState | null = null;
    for (let i = 0; i < 3; i++) {
      const r = reserveAttempt(s, t0, EMAIL_RULE);
      expect(r.allowed).toBe(true);
      s = r.state;
    }
    const fourth = reserveAttempt(s, t0, EMAIL_RULE);
    expect(fourth).toMatchObject({ allowed: false, retryAt: at(15 * MIN) });
    expect(fourth.state.lockedUntil).toEqual(at(15 * MIN));
  });

  it("does not extend an existing lock on another failure", () => {
    const locked: ThrottleState = { attempts: 3, windowStart: t0, lockedUntil: at(15 * MIN) };
    expect(recordFailure(locked, at(5 * MIN), EMAIL_RULE)).toBe(locked);
  });

  it("gives back one attempt after a success, never below zero", () => {
    expect(refundAttempt({ attempts: 4, windowStart: t0, lockedUntil: null }).attempts).toBe(3);
    expect(refundAttempt({ attempts: 0, windowStart: t0, lockedUntil: null }).attempts).toBe(0);
  });

  it("rounds the wait up to whole minutes, at least 1", () => {
    expect(minutesUntil(at(15 * MIN), t0)).toBe(15);
    expect(minutesUntil(at(14 * MIN + 1), t0)).toBe(15);
    expect(minutesUntil(at(10), t0)).toBe(1);
    expect(minutesUntil(t0, t0)).toBe(1);
  });
});

describe("sign-up limit (TS-09)", () => {
  /** Create `n` accounts at `now`, all allowed, and return the counter. */
  const create = (n: number, now: Date, state: ThrottleState | null = null) => {
    for (let i = 0; i < n; i++) {
      const r = reserveRegistration(state, now);
      if (!r.allowed) throw new Error("expected the account to be allowed");
      state = r.state;
    }
    return state as ThrottleState;
  };

  it("allows 5 accounts per hour", () => {
    expect(REGISTER_RULE).toEqual({ max: 5, windowMs: 60 * MIN });
  });

  it("refuses the sixth until the hour of the first one is over, and a refusal changes nothing", () => {
    const full = create(5, t0);
    expect(reserveRegistration(full, at(20 * MIN))).toEqual({ allowed: false, state: full, retryAt: at(60 * MIN) });
    expect(reserveRegistration(full, at(60 * MIN - 1)).allowed).toBe(false);
  });

  it("starts a new count after the hour", () => {
    const r = reserveRegistration(create(5, t0), at(60 * MIN));
    expect(r).toEqual({ allowed: true, state: { attempts: 1, windowStart: at(60 * MIN), lockedUntil: null } });
  });

  it("gives a place back when no account was created", () => {
    expect(reserveRegistration(refundAttempt(create(5, t0)), at(MIN)).allowed).toBe(true);
  });
});
