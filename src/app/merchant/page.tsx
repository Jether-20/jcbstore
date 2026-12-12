import type { Metadata } from "next";
import { requireMerchant } from "@/server/auth/session";

export const metadata: Metadata = { title: "Merchant dashboard" };

// Placeholder until the merchant dashboard is built. Only approved merchants get here (US-04).
export default async function MerchantDashboardPage() {
  const { merchant } = await requireMerchant();

  return (
    <div className="space-y-2">
      <h1 className="text-3xl font-bold">{merchant.storeName}</h1>
      <p className="text-muted-foreground">Your merchant dashboard is coming soon.</p>
    </div>
  );
}
