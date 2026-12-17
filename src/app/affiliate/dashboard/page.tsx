import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { requireAffiliate } from "@/server/auth/session";
import { getOrigin } from "@/lib/origin";
import { formatDateTime } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { conversionRate, productSummary, referralLink } from "@/server/domain/affiliate";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import {
  COMMISSIONS_PER_PAGE,
  countCommissions,
  getAffiliateStats,
  listCommissions,
} from "@/server/services/affiliate-dashboard";
import { CopyField } from "@/components/CopyField";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";

export const metadata: Metadata = { title: "Affiliate dashboard" };

const href = (page: number) => (page === 1 ? "/affiliate/dashboard" : `/affiliate/dashboard?page=${page}`);

/**
 * Affiliate dashboard (US-25, FR-AFF-07, 08; docs/05 8.7): the store link, clicks, referred orders,
 * conversion rate, earnings by status and the affiliate's own commissions, 10 per page.
 */
export default async function AffiliateDashboardPage(props: PageProps<"/affiliate/dashboard">) {
  const { affiliate } = await requireAffiliate();
  const { page: rawPage } = await props.searchParams;

  const [origin, stats, count] = await Promise.all([
    getOrigin(),
    getAffiliateStats(affiliate.id),
    countCommissions(affiliate.id),
  ]);
  const pageCount = totalPages(count, COMMISSIONS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(href(resolved.redirectTo));
  const commissions = await listCommissions(affiliate.id, resolved.page);

  const storeLink = affiliate.code ? referralLink(origin, "/", affiliate.code) : null;
  const { PENDING, APPROVED, PAID, REVERSED } = stats.earnings;
  const rows = commissions.map((c) => ({
    id: c.id,
    date: formatDateTime(c.createdAt),
    product: productSummary(c.merchantOrder.items[0]?.productName, c.merchantOrder._count.items),
    amount: formatPeso(c.amountCentavos),
    status: c.status,
  }));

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
          <StatCard label="Approved" value={formatPeso(APPROVED)} hint="Ready for payout" />
          <StatCard label="Paid" value={formatPeso(PAID)} />
          <StatCard label="Reversed" value={formatPeso(REVERSED)} hint="Refunded orders" />
        </div>
      </section>

      <section aria-labelledby="commissions" className="space-y-3">
        <h2 id="commissions" className="text-lg font-semibold">
          Commissions
        </h2>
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
          <>
            {/* Desktop: a table (docs/05 Tables). */}
            <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
              <table className="w-full text-sm">
                <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Product
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Amount
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 whitespace-nowrap text-neutral-600">{row.date}</td>
                      <td className="px-4 py-3 text-neutral-900">{row.product}</td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: stacked cards. */}
            <ul className="space-y-3 md:hidden">
              {rows.map((row) => (
                <li key={row.id} className="space-y-1 rounded-xl bg-white p-4 shadow-sm">
                  <p className="font-medium text-neutral-900">{row.product}</p>
                  <p className="text-sm text-neutral-600">{row.date}</p>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <StatusBadge status={row.status} />
                    <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
                  </div>
                </li>
              ))}
            </ul>

            <Pagination page={resolved.page} pageCount={pageCount} hrefFor={href} />
          </>
        )}
      </section>
    </div>
  );
}
