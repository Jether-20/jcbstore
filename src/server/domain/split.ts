/** Basis points in 100%. */
const BPS = 10_000;

export type LineSplit = {
  platformFeeCentavos: number;
  commissionCentavos: number;
  merchantEarningCentavos: number;
};

/**
 * The money split of one order item (docs/04 4.3, BR-05). The platform fee and the commission are
 * rounded down, so the merchant gets any remainder and the three parts always add up to the line
 * total. The commission is 0 without a valid referral.
 */
export function splitLine(
  lineTotalCentavos: number,
  platformFeeBps: number,
  commissionRateBps: number,
  hasValidReferral: boolean,
): LineSplit {
  const platformFeeCentavos = Math.floor((lineTotalCentavos * platformFeeBps) / BPS);
  const commissionCentavos = hasValidReferral ? Math.floor((lineTotalCentavos * commissionRateBps) / BPS) : 0;
  return {
    platformFeeCentavos,
    commissionCentavos,
    merchantEarningCentavos: lineTotalCentavos - platformFeeCentavos - commissionCentavos,
  };
}
