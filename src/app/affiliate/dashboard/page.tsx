import type { Metadata } from "next";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { requireAffiliate } from "@/server/auth/session";
import { getOrigin } from "@/lib/origin";
import { formatPeso } from "@/server/domain/money";
import { conversionRate, referralLink } from "@/server/domain/affiliate";
import {
  commissionRows,
  getAffiliateStats,
  listCommissions,
  RECENT_COMMISSIONS,
} from "@/server/services/affiliate-dashboard";
import { CommissionsList } from "@/components/affiliate/CommissionsList";
import { CopyField } from "@/components/CopyField";
import { EmptyState } from "@/components/EmptyState";
import { StatCard } from "@/components/StatCard";

export const metadata: Metadata = { title: "Affiliate dashboard" };

/**
 * Affiliate dashboard (US-25, FR-AFF-07, 08; docs/05 8.7): the store link, clicks, referred orders,
 * conversion rate, earnings by status and the newest 5 commissions. The full list is at
 * /affiliate/commissions (US-30).
 */
export default async function AffiliateDashboardPage() {
  const { affiliate } = await requireAffiliate();

  const [origin, stats, commissions] = await Promise.all([
    getOrigin(),
    getAffiliateStats(affiliate.id),
    listCommissions(affiliate.id, 1, RECENT_COMMISSIONS),
  ]);

  const storeLink = affiliate.code ? referralLink(origin, "/", affiliate.code) : null;
  const { PENDING, APPROVED, PAID, REVERSED } = stats.earnings;
  const rows = commissionRows(commissions);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Affiliate dashboard</h1>

      {storeLink && (
        <section aria-labelledby="your-link" className="space-y-2">
          <h2 id="your-link" className="text-lg font-semibold">
            Your referral link
          </h2>
          <CopyField label="Your store link" value={storeLink} />
        </section>
      )}

      <section aria-labelledby="stats" className="space-y-3">
        <h2 id="stats" className="sr-only">
          Your numbers
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Clicks" value={stats.clicks.toLocaleString("en-US")} />
          <StatCard label="Referred orders" value={stats.orders.toLocaleString("en-US")} hint="Paid orders only" />
          <StatCard label="Conversion rate" value={conversionRate(stats.orders, stats.clicks)} />
          <StatCard label="Earned" value={formatPeso(PENDING + APPROVED + PAID)} hint="Pending, approved and paid" />
        </div>
      </section>

      <section aria-labelledby="earnings" className="space-y-3">
        <h2 id="earnings" className="text-lg font-semibold">
          Earnings by status
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Pending" value={formatPeso(PENDING)} hint="Waiting for delivery and the return window" />
          <StatCard label="Approved" value={formatPeso(APPROVED)} hint="Ready for payout or requested" />
          <StatCard label="Paid" value={formatPeso(PAID)} />
          <StatCard label="Reversed" value={formatPeso(REVERSED)} hint="Refunded orders" />
        </div>
      </section>

      <section aria-labelledby="commissions" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="commissions" className="text-lg font-semibold">
            Recent commissions
          </h2>
          {rows.length > 0 && (
            <Link href="/affiliate/commissions" className="text-sm font-medium text-primary-700 hover:underline">
              See all →
            </Link>
          )}
        </div>
        {rows.length === 0 ? (
          <div className="rounded-xl bg-white shadow-sm">
            <EmptyState icon={Wallet} message="No commissions yet. Share your link to start earning.">
              {storeLink && (
                <div className="w-full max-w-md text-left">
                  <CopyField label="Copy your store link" value={storeLink} />
                </div>
              )}
            </EmptyState>
          </div>
        ) : (
          <CommissionsList rows={rows} />
        )}
      </section>
    </div>
  );
}
