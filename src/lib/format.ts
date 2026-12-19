/** Basis points → "10%", "12.5%", "5.25%". */
export const formatPercent = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

export const formatDate = (date: Date) =>
  date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

/** Date and time in the Philippines, for orders: "Dec 16, 2026, 11:16 PM" (US-17). */
export const formatDateTime = (date: Date) =>
  date.toLocaleString("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Parses a UUID id from a route param or form value. */
export function parseId(value: unknown): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value.toLowerCase() : null;
}
