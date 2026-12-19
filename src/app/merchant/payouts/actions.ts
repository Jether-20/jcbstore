"use server";

import { requireMerchant } from "@/server/auth/session";
import { submitPayoutRequest, type PayoutRequestState } from "@/server/payout-request";

/** A merchant requests a payout of their approved earnings (US-30, FR-MER-08). */
export async function requestMerchantPayoutAction(
  _prev: PayoutRequestState,
  formData: FormData,
): Promise<PayoutRequestState> {
  const { user, merchant } = await requireMerchant("/merchant/payouts");
  return submitPayoutRequest({ type: "MERCHANT", id: merchant.id }, user.id, formData, "/merchant/payouts");
}
