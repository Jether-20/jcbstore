/** Sentence case for a status: "AWAITING_PAYMENT" → "Awaiting payment" (docs/05 2.5). */
export function statusLabel(status: string): string {
  const words = status.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
