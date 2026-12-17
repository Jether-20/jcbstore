import type { Metadata } from "next";
import { requireAffiliate } from "@/server/auth/session";

export const metadata: Metadata = { title: "Affiliate dashboard" };

// Placeholder until the affiliate stories: links come with US-22 and stats and commissions with US-25.
export default async function AffiliateDashboardPage() {
  await requireAffiliate();
  return (
    <div className="space-y-2">
      <h1 className="text-3xl font-bold">Affiliate dashboard</h1>
      <p className="text-muted-foreground">Your share links and stats will show here soon.</p>
    </div>
  );
}
