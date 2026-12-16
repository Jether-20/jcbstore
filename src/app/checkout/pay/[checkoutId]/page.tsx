import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { getPaymentProvider } from "@/server/payments/provider";
import { isSimulatedCheckoutId } from "@/server/payments/simulated";
import { Button } from "@/components/ui/button";
import { simulatePaymentAction } from "./actions";

export const metadata: Metadata = { title: "GCash payment (test)" };

/**
 * Simulated GCash payment page (US-15, docs/04 4.1). Stands in for a payment company's page: no money
 * moves. Only the customer who placed the order can open it, and only while the order is `PENDING`.
 */
export default async function SimulatedPaymentPage(props: PageProps<"/checkout/pay/[checkoutId]">) {
  const { checkoutId } = await props.params;
  const user = await requireUser(`/checkout/pay/${checkoutId}`);
  // Only while simulated GCash is the payment provider (security review of US-16).
  if (getPaymentProvider().name !== "simulated" || !isSimulatedCheckoutId(checkoutId)) notFound();

  const order = await prisma.order.findFirst({
    where: { paymongoCheckoutId: checkoutId, customerId: user.id },
    select: { orderNumber: true, status: true, totalCentavos: true },
  });
  if (!order) notFound();
  const resultHref = `/checkout/result?order=${encodeURIComponent(order.orderNumber)}`;

  return (
    <div className="mx-auto max-w-sm space-y-4">
      <p className="flex items-center justify-center gap-2 rounded-xl bg-info-50 p-3 text-sm font-medium text-info-800">
        <FlaskConical className="size-4" aria-hidden />
        Test payment. No real money is charged.
      </p>
      <section aria-labelledby="pay-title" className="space-y-6 rounded-xl bg-white p-6 text-center shadow-sm">
        <div className="space-y-1">
          <p className="text-sm font-medium text-neutral-600">Simulated GCash</p>
          <h1 id="pay-title" className="text-xl font-semibold text-neutral-900">
            Pay JCBSTORE
          </h1>
        </div>
        <div className="space-y-1">
          <p className="text-3xl font-semibold text-neutral-900 tabular-nums">{formatPeso(order.totalCentavos)}</p>
          <p className="text-sm text-neutral-600 tabular-nums">Order {order.orderNumber}</p>
        </div>

        {order.status === "PENDING" ? (
          <div className="space-y-3">
            <form action={simulatePaymentAction.bind(null, checkoutId, "paid")}>
              <Button size="lg" className="h-12 w-full text-base">
                Pay {formatPeso(order.totalCentavos)}
              </Button>
            </form>
            <form action={simulatePaymentAction.bind(null, checkoutId, "failed")}>
              <Button variant="ghost" className="w-full">
                Cancel payment
              </Button>
            </form>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-neutral-600">This payment is closed.</p>
            <Button asChild variant="outline">
              <Link href={resultHref}>See your order</Link>
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
