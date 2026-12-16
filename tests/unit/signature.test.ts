import { describe, expect, it } from "vitest";
import { signPayload, verifySignature } from "@/server/payments/signature";

// Signing and verifying payment events (US-16, NFR-SEC-04).
const SECRET = "a".repeat(64);
const NOW = new Date("2026-12-16T12:00:00Z");
const BODY = '{"id":"evt_12345678","type":"payment.paid"}';

describe("payment event signatures", () => {
  it("accepts a body signed with the secret", () => {
    expect(verifySignature(BODY, signPayload(BODY, SECRET, NOW), SECRET, NOW)).toEqual({ ok: true });
  });

  it("refuses a changed body or another secret", () => {
    const header = signPayload(BODY, SECRET, NOW);
    expect(verifySignature(BODY.replace("paid", "failed"), header, SECRET, NOW)).toEqual({
      ok: false,
      reason: "mismatch",
    });
    expect(verifySignature(BODY, header, "b".repeat(64), NOW)).toEqual({ ok: false, reason: "mismatch" });
  });

  it("refuses an old or future signature (replay)", () => {
    const header = signPayload(BODY, SECRET, NOW);
    expect(verifySignature(BODY, header, SECRET, new Date(NOW.getTime() + 4 * 60_000)).ok).toBe(true);
    expect(verifySignature(BODY, header, SECRET, new Date(NOW.getTime() + 6 * 60_000))).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(verifySignature(BODY, header, SECRET, new Date(NOW.getTime() - 6 * 60_000)).ok).toBe(false);
  });

  it("refuses a missing or malformed header", () => {
    expect(verifySignature(BODY, null, SECRET, NOW)).toEqual({ ok: false, reason: "missing" });
    expect(verifySignature(BODY, "", SECRET, NOW)).toEqual({ ok: false, reason: "missing" });
    for (const bad of ["t=abc,v1=00", "v1=" + "0".repeat(64), "t=1,v1=xyz", "nonsense"]) {
      expect(verifySignature(BODY, bad, SECRET, NOW)).toEqual({ ok: false, reason: "malformed" });
    }
  });
});
