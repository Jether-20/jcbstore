import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleX, TriangleAlert, Undo2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { Button } from "@/components/ui/button";
import { WaitingForConfirmation } from "./WaitingForConfirmation";

export const metadata: Metadata = { title: "Payment" };

/**
 * Payment result (US-15, docs/05 8.5). Only the customer who placed the order can see it; any other
 * order number is "not found". Coming back here never changes the order: it shows "Waiting for
 * confirmation" until a verified payment event updates the status (US-16, FR-ORD-05).
 */
export default async function CheckoutResultPage(props: PageProps<"/checkout/result">) {
  const user = await requireUser("/checkout");
  const { order: orderNumber } = await props.searchParams;
  if (typeof orderNumber !== "string") notFound();

  const order = await prisma.order.findFirst({
    where: { orderNumber, customerId: user.id },
    select: { orderNumber: true, status: true, totalCentavos: true, refundDueCentavos: true },
  });
  if (!order) notFound();

  return (
    <div className="mx-auto max-w-md space-y-6 rounded-xl bg-white p-6 text-center shadow-sm" aria-live="polite">
      {/* US-41: the payment arrived but could not be applied; the order waits for a refund. */}
      {order.status === "PENDING" && order.refundDueCentavos === null && (
        <WaitingForConfirmation orderNumber={order.orderNumber} />
      )}
      {order.status === "PENDING" && order.refundDueCentavos !== null && (
        <>
          <TriangleAlert className="mx-auto size-10 text-warning-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Order could not be completed</h1>
            <p className="font-medium whitespace-nowrap text-neutral-900 tabular-nums">Order {order.orderNumber}</p>
            <p className="text-neutral-600">{`We received your payment of ${formatPeso(order.refundDueCentavos)} but could not complete this order: an item ran out of stock or is no longer available. Nothing was sold. An admin will return ${formatPeso(order.refundDueCentavos)} to your GCash; you do not need to do anything.`}</p>
          </div>
        </>
      )}
      {order.status === "REFUNDED" && (
        <>
          <Undo2 className="mx-auto size-10 text-neutral-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Payment refunded</h1>
            <p className="text-neutral-600">
              Order <span className="whitespace-nowrap tabular-nums">{order.orderNumber}</span> was refunded to your
              GCash.
            </p>
          </div>
        </>
      )}
      {order.status === "PAID" && (
        <>
          <CircleCheck className="mx-auto size-10 text-success-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Payment received!</h1>
            <p className="font-medium whitespace-nowrap text-neutral-900 tabular-nums">Order {order.orderNumber}</p>
            <p className="text-neutral-600 tabular-nums">{formatPeso(order.totalCentavos)} paid with GCash.</p>
          </div>
          <Button asChild>
            <Link href={`/account/orders/${encodeURIComponent(order.orderNumber)}`}>View order</Link>
          </Button>
        </>
      )}
      {order.status === "CANCELLED" && (
        <>
          <CircleX className="mx-auto size-10 text-danger-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Payment not completed</h1>
            <p className="text-neutral-600">
              Order <span className="whitespace-nowrap tabular-nums">{order.orderNumber}</span> was cancelled. Your cart
              is still there if you want to try again.
            </p>
          </div>
          <Button asChild>
            <Link href="/cart">Back to cart</Link>
          </Button>
        </>
      )}
      <Button asChild variant="outline">
        <Link href="/products">Continue shopping</Link>
      </Button>
    </div>
  );
}
