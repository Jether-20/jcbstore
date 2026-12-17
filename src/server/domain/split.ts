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

// ---------------------------------------------------------------- whole order (US-24)

/** The affiliate an order was referred by, as checked at payment. */
export type OrderReferral = { affiliateId: string; affiliateUserId: string; approved: boolean };

/**
 * Whether the order's referral earns commissions (docs/04 4.2, BR-10): the affiliate is still
 * approved and is not the buyer. Returns the affiliate, or null for no commission at all.
 */
export function validReferral(
  referral: OrderReferral | null,
  customerId: string,
): { affiliateId: string; affiliateUserId: string } | null {
  if (!referral || !referral.approved || referral.affiliateUserId === customerId) return null;
  return { affiliateId: referral.affiliateId, affiliateUserId: referral.affiliateUserId };
}

export type SplitInput = {
  platformFeeBps: number;
  /** From validReferral: null when the order earns no commission. */
  referral: { affiliateId: string; affiliateUserId: string } | null;
  merchantOrders: {
    id: string;
    merchantId: string;
    /** The merchant's owner: no commission on a store the referring affiliate owns. */
    merchantUserId: string;
    items: { id: string; lineTotalCentavos: number; commissionRateBps: number }[];
  }[];
};

export type OrderSplit = {
  items: ({ id: string; platformFeeBps: number; commissionRateBps: number } & LineSplit)[];
  /** One per merchant order: the sum of its items' merchant earnings. */
  earnings: { merchantOrderId: string; merchantId: string; amountCentavos: number }[];
  /** One per merchant order that earns the affiliate more than 0. */
  commissions: { merchantOrderId: string; affiliateId: string; amountCentavos: number }[];
};

/**
 * The money split of a paid order (US-24, docs/04 4.3): every item split with splitLine, then
 * summed per merchant order into one merchant earning and, with a valid referral, one commission.
 * Items of a store owned by the referring affiliate earn no commission.
 */
export function splitOrder({ platformFeeBps, referral, merchantOrders }: SplitInput): OrderSplit {
  const result: OrderSplit = { items: [], earnings: [], commissions: [] };
  for (const mo of merchantOrders) {
    const earnsCommission = referral !== null && mo.merchantUserId !== referral.affiliateUserId;
    let earning = 0;
    let commission = 0;
    for (const item of mo.items) {
      const split = splitLine(item.lineTotalCentavos, platformFeeBps, item.commissionRateBps, earnsCommission);
      result.items.push({ id: item.id, platformFeeBps, commissionRateBps: item.commissionRateBps, ...split });
      earning += split.merchantEarningCentavos;
      commission += split.commissionCentavos;
    }
    result.earnings.push({ merchantOrderId: mo.id, merchantId: mo.merchantId, amountCentavos: earning });
    if (referral && commission > 0) {
      result.commissions.push({
        merchantOrderId: mo.id,
        affiliateId: referral.affiliateId,
        amountCentavos: commission,
      });
    }
  }
  return result;
}
