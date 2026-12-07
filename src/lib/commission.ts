/** Commission for a set of order lines: Σ price × qty × product rate (basis points). */
export function calculateCommission(lines: { unitPriceCents: number; qty: number; commissionBps: number }[]) {
  return lines.reduce((total, l) => total + Math.floor((l.unitPriceCents * l.qty * l.commissionBps) / 10_000), 0);
}
