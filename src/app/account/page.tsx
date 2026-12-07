import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getAffiliateByUserId } from "@/lib/affiliate";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser("/account");
  const affiliate = getAffiliateByUserId(user.id);
  const orders = getDb()
    .prepare("SELECT id, total_cents, status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC")
    .all(user.id) as { id: number; total_cents: number; status: string; created_at: string }[];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Hi, {user.name}</h1>
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <Button variant="outline" asChild>
          <Link href={affiliate ? "/affiliate/dashboard" : "/affiliate"}>
            {affiliate ? "Affiliate dashboard" : "Become an affiliate"}
          </Link>
        </Button>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Orders</h2>
        {orders.length === 0 ? (
          <p className="text-muted-foreground">No orders yet.</p>
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4">Order</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="px-4 text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="px-4 font-medium">
                      <Link href={`/orders/${o.id}`} className="hover:underline">
                        #{o.id}
                      </Link>
                    </TableCell>
                    <TableCell>{formatDate(o.created_at)}</TableCell>
                    <TableCell>
                      <StatusBadge status={o.status} />
                    </TableCell>
                    <TableCell className="px-4 text-right">{formatMoney(o.total_cents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>
    </div>
  );
}
