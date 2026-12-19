"use server";

import { requireAffiliate } from "@/server/auth/session";
import { submitPayoutRequest, type PayoutRequestState } from "@/server/payout-request";

/** An affiliate requests a payout of their approved commissions (US-30, FR-AFF-09). */
export async function requestAffiliatePayoutAction(
  _prev: PayoutRequestState,
  formData: FormData,
): Promise<PayoutRequestState> {
  const { user, affiliate } = await requireAffiliate("/affiliate/payouts");
  return submitPayoutRequest({ type: "AFFILIATE", id: affiliate.id }, user.id, formData, "/affiliate/payouts");
}
