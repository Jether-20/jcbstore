const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const formatMoney = (cents: number) => currency.format(cents / 100);

export const formatPercent = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;

export const formatDate = (date: Date) =>
  date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

/** Parses a positive integer id from a route param or form value. */
export function parseId(value: unknown): number | null {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

/** Formats an amount in centavos as Philippine pesos, e.g. 150050 -> "₱1,500.50". */
export const formatPeso = (centavos: number) => peso.format(centavos / 100);
