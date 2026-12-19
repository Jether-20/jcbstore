import type { Metadata } from "next";
import { requireAffiliate } from "@/server/auth/session";
import { getPayoutOverview } from "@/server/services/payouts";
import { PayoutsView } from "@/components/payouts/PayoutsView";
import { requestAffiliatePayoutAction } from "./actions";

export const metadata: Metadata = { title: "Payouts" };

/** An affiliate's approved balance, GCash number and payout requests (US-30, FR-AFF-09). */
export default async function AffiliatePayoutsPage() {
  const { affiliate } = await requireAffiliate();
  const overview = await getPayoutOverview({ type: "AFFILIATE", id: affiliate.id });
  return <PayoutsView overview={overview} itemWord="commissions" action={requestAffiliatePayoutAction} />;
}
