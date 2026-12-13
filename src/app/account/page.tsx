import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { checkAffiliate, checkMerchant, requireUser } from "@/server/auth/session";
import { formatDate } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const isAffiliate = (await checkAffiliate()).decision === "allow";
  const isMerchant = (await checkMerchant()).decision === "allow";
  const orders = await prisma.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Hi, {user.name}</h1>
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/account/profile">Edit profile</Link>
          </Button>
          {/* Admins cannot apply as merchants (US-06). */}
          {user.role !== "ADMIN" && (
            <Button variant="outline" asChild>
              <Link href={isMerchant ? "/merchant" : "/account/become-merchant"}>
                {isMerchant ? "Merchant dashboard" : "Become a merchant"}
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={isAffiliate ? "/affiliate/dashboard" : "/account/become-affiliate"}>
              {isAffiliate ? "Affiliate dashboard" : "Become an affiliate"}
            </Link>
          </Button>
        </div>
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
                    <TableCell>{formatDate(o.createdAt)}</TableCell>
                    <TableCell>
                      <StatusBadge status={o.status} />
                    </TableCell>
                    <TableCell className="px-4 text-right">{formatPeso(o.totalCents)}</TableCell>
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
