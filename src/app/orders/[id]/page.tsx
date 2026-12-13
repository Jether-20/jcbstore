import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { formatDate, parseId } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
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
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  // Customers can only see their own orders; admins can see all.
  if (!order || (order.userId !== user.id && user.role !== "ADMIN")) notFound();

  const { items } = order;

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
                <span>{formatPeso(i.unitPriceCents * i.qty)}</span>
              </li>
            ))}
          </ul>
          <Separator />
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>{formatPeso(order.totalCents)}</span>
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
