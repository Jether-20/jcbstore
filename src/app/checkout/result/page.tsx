import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { Button } from "@/components/ui/button";
import { RefreshWhilePending } from "./RefreshWhilePending";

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
    select: { orderNumber: true, status: true, totalCentavos: true },
  });
  if (!order) notFound();

  return (
    <div className="mx-auto max-w-md space-y-6 rounded-xl bg-white p-6 text-center shadow-sm" aria-live="polite">
      {order.status === "PENDING" && (
        <>
          <LoaderCircle className="mx-auto size-10 animate-spin text-neutral-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Waiting for confirmation</h1>
            <p className="text-neutral-600">
              Confirming your GCash payment for order{" "}
              <span className="font-medium text-neutral-900 tabular-nums">{order.orderNumber}</span>…
            </p>
          </div>
          <RefreshWhilePending />
        </>
      )}
      {order.status === "PAID" && (
        <>
          <CircleCheck className="mx-auto size-10 text-success-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Payment received!</h1>
            <p className="font-medium text-neutral-900 tabular-nums">Order {order.orderNumber}</p>
            <p className="text-neutral-600 tabular-nums">{formatPeso(order.totalCentavos)} paid with GCash.</p>
          </div>
        </>
      )}
      {order.status === "CANCELLED" && (
        <>
          <CircleX className="mx-auto size-10 text-danger-600" aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-neutral-900">Payment not completed</h1>
            <p className="text-neutral-600">
              Order <span className="tabular-nums">{order.orderNumber}</span> was cancelled. Your cart is still there if
              you want to try again.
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
