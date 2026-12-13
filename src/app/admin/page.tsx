import type { Metadata } from "next";
import Link from "next/link";
import { getAdminTotals, listAffiliatesWithStats, listRecentCommissions, listRecentOrders } from "@/lib/admin";
import { requireAdmin } from "@/server/auth/session";
import { formatDate } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import {
  approveCommissionAction,
  markCommissionPaidAction,
  refundOrderAction,
  setAffiliateStatusAction,
} from "@/lib/actions";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Admin" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      <Card className="py-0">{children}</Card>
    </section>
  );
}

export default async function AdminPage() {
  await requireAdmin();
  const [orders, commissions, affiliates, totals] = await Promise.all([
    listRecentOrders(),
    listRecentCommissions(),
    listAffiliatesWithStats(),
    getAdminTotals(),
  ]);

  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-bold">Admin</h1>

      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Revenue (paid orders)" value={formatPeso(totals.revenue)} />
        <StatCard label="Commissions outstanding" value={formatPeso(totals.owed)} />
        <StatCard label="Active affiliates" value={totals.activeAffiliates.toString()} />
      </section>

      <Section title="Commissions">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4">Date</TableHead>
              <TableHead>Order</TableHead>
              <TableHead>Affiliate</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="px-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {commissions.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="px-4">{formatDate(c.created_at)}</TableCell>
                <TableCell>
                  <Link href={`/orders/${c.order_id}`} className="hover:underline">
                    #{c.order_id}
                  </Link>
                </TableCell>
                <TableCell className="font-mono">{c.code}</TableCell>
                <TableCell>{formatPeso(c.amount_cents)}</TableCell>
                <TableCell>
                  <StatusBadge status={c.status} />
                </TableCell>
                <TableCell className="px-4 text-right">
                  {c.status === "pending" && (
                    <form action={approveCommissionAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <Button variant="outline" size="sm">
                        Approve
                      </Button>
                    </form>
                  )}
                  {c.status === "approved" && (
                    <form action={markCommissionPaidAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <Button variant="brand" size="sm">
                        Mark paid
                      </Button>
                    </form>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section title="Orders">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4">Order</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Referred by</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="px-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="px-4">
                  <Link href={`/orders/${o.id}`} className="hover:underline">
                    #{o.id}
                  </Link>
                </TableCell>
                <TableCell>{formatDate(o.created_at)}</TableCell>
                <TableCell>{o.customer}</TableCell>
                <TableCell className="font-mono">{o.affiliate_code ?? "—"}</TableCell>
                <TableCell>{formatPeso(o.total_cents)}</TableCell>
                <TableCell>
                  <StatusBadge status={o.status} />
                </TableCell>
                <TableCell className="px-4 text-right">
                  {o.status === "paid" && (
                    <form action={refundOrderAction}>
                      <input type="hidden" name="id" value={o.id} />
                      <Button variant="destructive" size="sm">
                        Refund
                      </Button>
                    </form>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section title="Affiliates">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-4">Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Clicks</TableHead>
              <TableHead>Orders</TableHead>
              <TableHead>Earned</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="px-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {affiliates.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="px-4 font-mono">{a.code}</TableCell>
                <TableCell>
                  {a.name}
                  <span className="block text-xs text-muted-foreground">{a.email}</span>
                </TableCell>
                <TableCell>{a.clicks}</TableCell>
                <TableCell>{a.orders}</TableCell>
                <TableCell>{formatPeso(a.earned_cents)}</TableCell>
                <TableCell>
                  <StatusBadge status={a.status} />
                </TableCell>
                <TableCell className="px-4 text-right">
                  <form action={setAffiliateStatusAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="status" value={a.status === "active" ? "suspended" : "active"} />
                    <Button variant="outline" size="sm">
                      {a.status === "active" ? "Suspend" : "Reactivate"}
                    </Button>
                  </form>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
