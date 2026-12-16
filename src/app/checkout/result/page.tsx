import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Order placed" };

/**
 * Shown after checkout (US-14). Only the customer who placed the order can see it; any other order
 * number is "not found". US-15 adds the GCash payment and US-16 the "Payment received" state.
 */
export default async function CheckoutResultPage(props: PageProps<"/checkout/result">) {
  const user = await requireUser("/checkout");
  const { order: orderNumber } = await props.searchParams;
  if (typeof orderNumber !== "string") notFound();

  const order = await prisma.order.findFirst({
    where: { orderNumber, customerId: user.id },
    select: {
      orderNumber: true,
      status: true,
      totalCentavos: true,
      _count: { select: { merchantOrders: true } },
    },
  });
  if (!order) notFound();
  const stores = order._count.merchantOrders;

  return (
    <div className="mx-auto max-w-md space-y-6 rounded-xl bg-white p-6 text-center shadow-sm">
      <CircleCheck className="mx-auto size-10 text-success-600" aria-hidden />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-neutral-900">Order placed</h1>
        <p className="font-medium text-neutral-900 tabular-nums">{order.orderNumber}</p>
        <StatusBadge status={order.status} />
      </div>
      <p className="text-neutral-600">
        {formatPeso(order.totalCentavos)} from {stores} {stores === 1 ? "store" : "stores"}. Your order waits for
        payment; paying with GCash opens soon.
      </p>
      <Button asChild variant="outline">
        <Link href="/products">Continue shopping</Link>
      </Button>
    </div>
  );
}
