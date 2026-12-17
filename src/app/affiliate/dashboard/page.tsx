import type { Metadata } from "next";
import Link from "next/link";
import { requireAffiliate } from "@/server/auth/session";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Affiliate dashboard" };

// Placeholder until US-25 adds the stats and commissions. Links are on /affiliate/links (US-22).
export default async function AffiliateDashboardPage() {
  await requireAffiliate();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Affiliate dashboard</h1>
      <p className="text-muted-foreground">Your clicks, referred orders and earnings will show here soon.</p>
      <Button asChild>
        <Link href="/affiliate/links">Get your links</Link>
      </Button>
    </div>
  );
}
