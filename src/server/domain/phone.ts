/**
 * Philippine mobile numbers (US-06 contact and GCash payout numbers).
 *
 * Accepts the usual ways people type them and returns the local 11-digit form, or null:
 *   "0917 123 4567", "0917-123-4567", "(0917) 1234567", "+63 917 123 4567", "639171234567"
 *   → "09171234567"
 * Landlines, 10-digit numbers, letters and other countries are rejected.
 *
 * Pure function: fully unit-tested (tests/unit/phone.test.ts).
 */
export function normalizePhMobile(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, "");
  const match = /^(?:\+63|63|0)(9\d{9})$/.exec(compact);
  return match ? `0${match[1]}` : null;
}

/** "09171234567" → "0917 123 4567" for display. */
export function formatPhMobile(number: string): string {
  return /^09\d{9}$/.test(number) ? `${number.slice(0, 4)} ${number.slice(4, 7)} ${number.slice(7)}` : number;
}
