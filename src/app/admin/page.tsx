import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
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

type OrderRow = {
  id: number;
  customer: string;
  total_cents: number;
  status: string;
  created_at: string;
  affiliate_code: string | null;
};
type CommissionRow = {
  id: number;
  order_id: number;
  code: string;
  amount_cents: number;
  status: string;
  created_at: string;
};
type AffiliateRow = {
  id: number;
  code: string;
  name: string;
  email: string;
  status: string;
  clicks: number;
  orders: number;
  earned_cents: number;
};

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
  const db = getDb();

  const orders = db
    .prepare(
      `SELECT o.id, u.email AS customer, o.total_cents, o.status, o.created_at, a.code AS affiliate_code
         FROM orders o JOIN users u ON u.id = o.user_id LEFT JOIN affiliates a ON a.id = o.affiliate_id
        ORDER BY o.created_at DESC LIMIT 50`,
    )
    .all() as OrderRow[];

  const commissions = db
    .prepare(
      `SELECT c.id, c.order_id, a.code, c.amount_cents, c.status, c.created_at
         FROM commissions c JOIN affiliates a ON a.id = c.affiliate_id
        ORDER BY c.created_at DESC LIMIT 50`,
    )
    .all() as CommissionRow[];

  const affiliates = db
    .prepare(
      `SELECT a.id, a.code, u.name, u.email, a.status,
              (SELECT COUNT(*) FROM referral_clicks r WHERE r.affiliate_id = a.id) AS clicks,
              (SELECT COUNT(*) FROM orders o WHERE o.affiliate_id = a.id AND o.status = 'paid') AS orders,
              (SELECT COALESCE(SUM(amount_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status != 'void') AS earned_cents
         FROM affiliates a JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC`,
    )
    .all() as AffiliateRow[];

  const revenue = (db.prepare("SELECT COALESCE(SUM(total_cents), 0) AS n FROM orders WHERE status = 'paid'").get() as { n: number }).n;
  const owed = (
    db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM commissions WHERE status IN ('pending', 'approved')").get() as {
      n: number;
    }
  ).n;

  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-bold">Admin</h1>

      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Revenue (paid orders)" value={formatMoney(revenue)} />
        <StatCard label="Commissions outstanding" value={formatMoney(owed)} />
        <StatCard label="Affiliates" value={affiliates.length.toString()} />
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
                <TableCell>{formatMoney(c.amount_cents)}</TableCell>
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
                <TableCell>{formatMoney(o.total_cents)}</TableCell>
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
                <TableCell>{formatMoney(a.earned_cents)}</TableCell>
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
