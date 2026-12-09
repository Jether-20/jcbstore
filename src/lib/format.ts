const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const formatMoney = (cents: number) => currency.format(cents / 100);

export const formatPercent = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;

export const formatDate = (date: Date) =>
  date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Parses a UUID id from a route param or form value. */
export function parseId(value: unknown): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value.toLowerCase() : null;
}

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

/** Formats an amount in centavos as Philippine pesos, e.g. 150050 -> "₱1,500.50". */
export const formatPeso = (centavos: number) => peso.format(centavos / 100);
