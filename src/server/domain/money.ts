// Pure money helpers. Amounts are integer centavos (docs/04-system-design.md 3.1).

let peso: Intl.NumberFormat | undefined;

/**
 * Formats an amount in centavos as Philippine pesos, e.g. 129900 -> "₱1,299.00".
 *
 * The formatter is made on first use, then kept: making one is slow on a phone, and the search box
 * brings this file to every page, where most visits never format a price in the browser (NFR-PERF-01).
 */
export function formatPeso(centavos: number): string {
  peso ??= new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
  return peso.format(centavos / 100);
}

export const MIN_PRICE_CENTAVOS = 100; // ₱1.00
export const MAX_PRICE_CENTAVOS = 99_999_999; // ₱999,999.99

/**
 * A price typed in pesos → integer centavos, or an error message. Never uses floating point:
 * "1,299.50" is split into "1299" and "50" and joined as 129950.
 * Accepts "1299", "1,299.5", "₱ 99.90", " 99 ". Rejects more than 2 decimals ("99.999"),
 * negatives, exponents ("1e3"), and anything that is not a plain number.
 */
export function parsePesos(input: string): { centavos: number } | { error: string } {
  const text = input.replace(/[₱,\s]/g, "").replace(/^PHP/i, "");
  if (text === "") return { error: "Enter a price." };
  if (/^\d+\.\d{3,}$/.test(text)) return { error: "Use at most 2 decimal places." };
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return { error: "Enter a price in pesos, like 1,299.50." };
  const centavos = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (centavos < MIN_PRICE_CENTAVOS) return { error: "The price must be at least ₱1.00." };
  if (centavos > MAX_PRICE_CENTAVOS) return { error: "The price must be at most ₱999,999.99." };
  return { centavos };
}

/** Centavos → the text shown in a price field: 129950 → "1299.50". */
export const centavosToInput = (centavos: number) =>
  `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;

/**
 * A typed percentage → basis points: "12.5" → 1250, "5.25" → 525. At most 2 decimal places, so
 * every value is a whole number of basis points (US-33). Range checks are done by the caller.
 */
export function parsePercentToBps(
  input: string,
  emptyMessage = "Enter a commission rate.",
): { bps: number } | { error: string } {
  const text = input.replace(/[%\s]/g, "");
  if (text === "") return { error: emptyMessage };
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return { error: "Enter a percentage with at most 2 decimal places, like 12.5." };
  return { bps: Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) };
}

/** Basis points → the text shown in a percentage field: 1250 → "12.5", 1000 → "10", 525 → "5.25". */
export const bpsToInput = (bps: number) => String(Number((bps / 100).toFixed(2)));
