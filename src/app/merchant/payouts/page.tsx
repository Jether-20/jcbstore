import type { Metadata } from "next";
import { requireMerchant } from "@/server/auth/session";
import { getPayoutOverview } from "@/server/services/payouts";
import { PayoutsView } from "@/components/payouts/PayoutsView";
import { requestMerchantPayoutAction } from "./actions";

export const metadata: Metadata = { title: "Payouts" };

/** A merchant's approved balance, GCash number and payout requests (US-30, FR-MER-08). */
export default async function MerchantPayoutsPage() {
  const { merchant } = await requireMerchant();
  const overview = await getPayoutOverview({ type: "MERCHANT", id: merchant.id });
  return <PayoutsView overview={overview} itemWord="earnings" action={requestMerchantPayoutAction} />;
}
