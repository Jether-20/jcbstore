import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Order" };

export default async function OrderPage(props: PageProps<"/orders/[id]">) {
  const { id } = await props.params;
  const { placed } = await props.searchParams;
  const user = await requireUser(`/orders/${id}`);

  const db = getDb();
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(Number(id)) as
    | { id: number; user_id: number; total_cents: number; status: string; created_at: string }
    | undefined;
  // Customers can only see their own orders; admins can see all.
  if (!order || (order.user_id !== user.id && user.role !== "admin")) notFound();

  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order.id) as {
    id: number;
    name: string;
    unit_price_cents: number;
    qty: number;
  }[];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {placed && (
        <Alert className="border-brand/30 bg-brand/10">
          <CircleCheck className="text-brand" />
          <AlertTitle>Thank you! Your order is confirmed.</AlertTitle>
          <AlertDescription>This is a demo — no payment was taken.</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Order #{order.id}</CardTitle>
          <CardDescription>Placed {formatDate(order.created_at)}</CardDescription>
          <CardAction>
            <StatusBadge status={order.status} />
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y">
            {items.map((i) => (
              <li key={i.id} className="flex justify-between py-2">
                <span>
                  {i.name} × {i.qty}
                </span>
                <span>{formatMoney(i.unit_price_cents * i.qty)}</span>
              </li>
            ))}
          </ul>
          <Separator />
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>{formatMoney(order.total_cents)}</span>
          </div>
        </CardContent>
      </Card>
      <Button variant="ghost" asChild>
        <Link href="/account">
          <ArrowLeft /> All my orders
        </Link>
      </Button>
    </div>
  );
}
