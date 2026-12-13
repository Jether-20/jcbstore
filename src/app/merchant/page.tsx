import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/server/auth/session";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Merchant dashboard" };

// Placeholder until the merchant dashboard is built. Only approved merchants get here (US-04).
export default async function MerchantDashboardPage() {
  const { merchant } = await requireMerchant();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{merchant.storeName}</h1>
      <p className="text-muted-foreground">Sales and orders show here soon. For now, manage your products.</p>
      <Button asChild>
        <Link href="/merchant/products">Go to products</Link>
      </Button>
    </div>
  );
}
