import { createHmac, timingSafeEqual } from "node:crypto";

/** The header that carries a payment event's signature (US-16). */
export const SIGNATURE_HEADER = "x-payment-signature";

/** Events older or newer than this are refused, so a captured event cannot be replayed later. */
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

const hmac = (secret: string, timestamp: number, body: string) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

/**
 * Signs a payment event body like payment companies do (US-16): `t=<unix seconds>,v1=<hex>`, where
 * v1 is HMAC-SHA256 of "<t>.<body>" with the webhook secret.
 */
export function signPayload(body: string, secret: string, now: Date): string {
  const t = Math.floor(now.getTime() / 1000);
  return `t=${t},v1=${hmac(secret, t, body)}`;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "expired" | "mismatch" };

/**
 * Checks a signature header against the exact body received (NFR-SEC-04). Compares in constant time
 * and refuses timestamps more than {@link SIGNATURE_TOLERANCE_SECONDS} away from `now`.
 */
export function verifySignature(body: string, header: string | null, secret: string, now: Date): SignatureCheck {
  if (!header) return { ok: false, reason: "missing" };
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const i = part.indexOf("=");
      return [part.slice(0, i).trim(), part.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isInteger(t) || typeof v1 !== "string" || !/^[0-9a-f]{64}$/.test(v1)) {
    return { ok: false, reason: "malformed" };
  }
  if (Math.abs(Math.floor(now.getTime() / 1000) - t) > SIGNATURE_TOLERANCE_SECONDS) {
    return { ok: false, reason: "expired" };
  }
  const expected = Buffer.from(hmac(secret, t, body), "hex");
  return timingSafeEqual(expected, Buffer.from(v1, "hex")) ? { ok: true } : { ok: false, reason: "mismatch" };
}
