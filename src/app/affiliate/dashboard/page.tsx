import type { Metadata } from "next";
import { CircleAlert } from "lucide-react";
import { requireAffiliate } from "@/server/auth/session";
import { AFFILIATE_RULES, getAffiliateByUserId, getAffiliateStats, listAffiliateCommissions } from "@/lib/affiliate";
import { listProducts } from "@/lib/products";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import { getOrigin } from "@/lib/origin";
import { CopyField } from "@/components/CopyField";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Affiliate dashboard" };

export default async function AffiliateDashboardPage() {
  const { user } = await requireAffiliate();
  // Stats still come from the legacy Affiliate record until the affiliate dashboard is rebuilt (US-25).
  const affiliate = await getAffiliateByUserId(user.id);
  if (!affiliate) {
    return (
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">Affiliate dashboard</h1>
        <p className="text-muted-foreground">Your share links and stats will show here soon.</p>
      </div>
    );
  }

  const origin = await getOrigin();
  const stats = await getAffiliateStats(affiliate.id);
  const commissions = await listAffiliateCommissions(affiliate.id);
  const products = await listProducts();
  const baseLink = `${origin}/r/${affiliate.code}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Affiliate dashboard</h1>
          <p className="text-muted-foreground">
            Code <span className="font-mono font-semibold text-foreground">{affiliate.code}</span>
          </p>
        </div>
        <StatusBadge status={affiliate.status} />
      </div>

      {affiliate.status === "suspended" && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>Your affiliate account is suspended. Links will not track new sales.</AlertDescription>
        </Alert>
      )}

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Link clicks" value={stats.clicks.toLocaleString()} />
        <StatCard label="Referred orders" value={stats.orders.toLocaleString()} />
        <StatCard label="Conversion" value={`${(stats.conversionRate * 100).toFixed(1)}%`} />
        <StatCard label="Referred sales" value={formatMoney(stats.sales)} />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <StatCard
          label="Pending"
          value={formatMoney(stats.commissions.pending)}
          hint={`In ${AFFILIATE_RULES.holdDays}-day refund window`}
        />
        <StatCard label="Approved" value={formatMoney(stats.commissions.approved)} hint="Ready for next payout" />
        <StatCard label="Paid out" value={formatMoney(stats.commissions.paid)} hint="Lifetime" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Your links</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <CopyField label="Store link" value={baseLink} />
          <details>
            <summary className="cursor-pointer font-medium">Product links</summary>
            <ul className="mt-4 space-y-4">
              {products.map((p) => (
                <li key={p.id} className="space-y-1">
                  <p>
                    {p.emoji} {p.name} — earn {formatPercent(p.commissionBps)} (
                    {formatMoney(Math.floor((p.priceCents * p.commissionBps) / 10_000))} per unit)
                  </p>
                  <CopyField value={`${baseLink}?to=${encodeURIComponent(`/products/${p.slug}`)}`} />
                </li>
              ))}
            </ul>
          </details>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Commissions</h2>
        {commissions.length === 0 ? (
          <p className="text-muted-foreground">No referred sales yet. Share a link to get started.</p>
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4">Date</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Sale</TableHead>
                  <TableHead>Commission</TableHead>
                  <TableHead className="px-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {commissions.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="px-4">{formatDate(c.createdAt)}</TableCell>
                    <TableCell>#{c.orderId}</TableCell>
                    <TableCell>{formatMoney(c.orderTotalCents)}</TableCell>
                    <TableCell className="font-medium">{formatMoney(c.amountCents)}</TableCell>
                    <TableCell className="px-4">
                      <StatusBadge status={c.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
        <p className="text-xs text-muted-foreground">
          Customer identities are never shown to affiliates. Only sales of products count — there are no rewards for
          recruiting.
        </p>
      </section>
    </div>
  );
}
