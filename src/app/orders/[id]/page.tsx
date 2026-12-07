import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { formatDate, formatMoney, parseId } from "@/lib/format";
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

  const orderId = parseId(id);
  if (!orderId) notFound();
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  // Customers can only see their own orders; admins can see all.
  if (!order || (order.userId !== user.id && user.role !== "admin")) notFound();

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));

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
          <CardDescription>Placed {formatDate(order.createdAt)}</CardDescription>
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
                <span>{formatMoney(i.unitPriceCents * i.qty)}</span>
              </li>
            ))}
          </ul>
          <Separator />
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>{formatMoney(order.totalCents)}</span>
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
