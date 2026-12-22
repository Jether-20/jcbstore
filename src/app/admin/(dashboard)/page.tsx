import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { getAdminStats } from "@/server/services/admin-dashboard";
import { StatCard } from "@/components/StatCard";

export const metadata: Metadata = { title: "Admin" };

const count = (n: number) => n.toLocaleString("en-US");

/**
 * Admin dashboard (US-36, FR-ADM-10): sales and platform fees of paid orders, paid orders, approved
 * merchants and affiliates, money owed and open payout requests. Only admins get here (US-04).
 */
export default async function AdminDashboardPage() {
  await requireAdmin();
  const stats = await getAdminStats();

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Dashboard</h1>

      <section aria-labelledby="sales" className="space-y-3">
        <h2 id="sales" className="text-lg font-semibold">
          Sales
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Total sales" value={formatPeso(stats.salesCentavos)} hint="Paid orders, not refunded" />
          <StatCard label="Platform fees" value={formatPeso(stats.platformFeesCentavos)} hint="From paid orders" />
          <StatCard label="Paid orders" value={count(stats.paidOrders)} />
        </div>
      </section>

      <section aria-labelledby="members" className="space-y-3">
        <h2 id="members" className="text-lg font-semibold">
          Members
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Approved merchants" value={count(stats.approvedMerchants)} />
          <StatCard label="Approved affiliates" value={count(stats.approvedAffiliates)} />
        </div>
      </section>

      <section aria-labelledby="payouts" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="payouts" className="text-lg font-semibold">
            Payouts
          </h2>
          <Link href="/admin/payouts" className="text-sm font-medium text-primary-700 hover:underline">
            See payouts →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Owed"
            value={formatPeso(stats.owedCentavos)}
            hint={`Approved, not paid: ${formatPeso(stats.owedToMerchantsCentavos)} to merchants, ${formatPeso(stats.owedToAffiliatesCentavos)} to affiliates`}
          />
          <StatCard
            label="Open payout requests"
            value={count(stats.openPayoutRequests)}
            hint={`${formatPeso(stats.openPayoutCentavos)} requested`}
          />
        </div>
      </section>
    </div>
  );
}
