import type { Metadata } from "next";
import Link from "next/link";
import { PackageCheck } from "lucide-react";
import { requireMerchant } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { DASHBOARD_TO_SHIP, getMerchantStats } from "@/server/services/merchant-dashboard";
import { listOldestToShip, merchantOrderRows } from "@/server/services/merchant-orders";
import { EmptyState } from "@/components/EmptyState";
import { MerchantOrdersTable } from "@/components/merchant/MerchantOrdersTable";
import { StatCard } from "@/components/StatCard";

export const metadata: Metadata = { title: "Merchant dashboard" };

/**
 * Merchant dashboard (US-28, FR-MER-07, docs/05 8.6): sales, orders to ship, earnings by status and
 * the five oldest orders to ship. Only approved merchants get here (US-04), and every number is
 * their own store's.
 */
export default async function MerchantDashboardPage() {
  const { merchant } = await requireMerchant();

  const [stats, toShip] = await Promise.all([
    getMerchantStats(merchant.id),
    listOldestToShip(merchant.id, DASHBOARD_TO_SHIP),
  ]);
  const { PENDING, APPROVED, PAID, REVERSED } = stats.earnings;
  const rows = merchantOrderRows(toShip);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-neutral-600">{merchant.storeName}</p>
      </div>

      <section aria-labelledby="stats" className="space-y-3">
        <h2 id="stats" className="sr-only">
          Your store
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Sales" value={formatPeso(stats.salesCentavos)} hint="Paid orders, not refunded" />
          <StatCard label="To ship" value={stats.toShip.toLocaleString("en-US")} hint="Paid orders waiting for you" />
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

      <section aria-labelledby="to-ship" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="to-ship" className="text-lg font-semibold">
            Orders to ship
          </h2>
          {rows.length > 0 && (
            <Link
              href="/merchant/orders?status=to_ship"
              className="text-sm font-medium text-primary-700 hover:underline"
            >
              See all →
            </Link>
          )}
        </div>
        {rows.length === 0 ? (
          <div className="rounded-xl bg-white shadow-sm">
            <EmptyState icon={PackageCheck} message="Nothing to ship. New paid orders show here." />
          </div>
        ) : (
          <MerchantOrdersTable rows={rows} />
        )}
      </section>
    </div>
  );
}
