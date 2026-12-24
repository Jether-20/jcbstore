import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, TriangleAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { formatPhMobile } from "@/server/domain/phone";
import { unappliedPaymentNotice } from "@/server/domain/unapplied-payment";
import { getCustomerOrder } from "@/server/services/orders";
import { ProductImage } from "@/components/ProductCard";
import { StatusBadge } from "@/components/StatusBadge";

export async function generateMetadata(props: PageProps<"/account/orders/[orderNumber]">): Promise<Metadata> {
  const { orderNumber } = await props.params;
  return { title: `Order ${orderNumber}` };
}

/**
 * Order detail (US-17, FR-ORD-09, FR-ORD-10): items grouped by merchant with each merchant order's
 * status. Only the customer who placed the order can open it; anyone else gets "not found".
 */
export default async function OrderDetailPage(props: PageProps<"/account/orders/[orderNumber]">) {
  const { orderNumber } = await props.params;
  const user = await requireUser();
  const order = await getCustomerOrder(user.id, orderNumber);
  if (!order) notFound();

  // US-41: payments received that could not be applied.
  const needsRefund = order.unappliedPayments.some((p) => p.refundedAt === null);
  const when = order.refundedAt
    ? `Refunded ${formatDateTime(order.refundedAt)}`
    : order.paidAt
      ? `Paid ${formatDateTime(order.paidAt)}`
      : order.cancelledAt
        ? `Cancelled ${formatDateTime(order.cancelledAt)}`
        : `Placed ${formatDateTime(order.createdAt)}`;

  return (
    <div className="space-y-6">
      <Link
        href="/account/orders"
        className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900 hover:underline"
      >
        <ChevronLeft className="size-4" aria-hidden />
        My orders
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold whitespace-nowrap text-neutral-900 tabular-nums">
            Order {order.orderNumber}
          </h1>
          <p className="text-sm text-neutral-600">{when}</p>
        </div>
        <span className="inline-flex flex-wrap gap-1">
          <StatusBadge status={order.status} />
          {needsRefund && <StatusBadge status="NEEDS_REFUND" label="Refund in progress" />}
        </span>
      </div>

      {order.unappliedPayments.map((p) => (
        <p
          key={p.id}
          role="status"
          className={`flex items-start gap-2 rounded-xl p-4 text-sm ${p.refundedAt ? "bg-neutral-100 text-neutral-700" : "bg-warning-50 text-warning-800"}`}
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {unappliedPaymentNotice(p)}
        </p>
      ))}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
        <div className="space-y-4">
          {order.merchantOrders.map((mo) => (
            <section
              key={mo.id}
              aria-labelledby={`store-${mo.id}`}
              className="rounded-xl bg-white p-4 shadow-sm md:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`store-${mo.id}`} className="text-lg font-semibold text-neutral-900">
                  {mo.merchant.storeName}
                </h2>
                <StatusBadge status={mo.status} />
              </div>
              <ul className="divide-y divide-neutral-200">
                {mo.items.map((item) => (
                  <li key={item.id} className="flex gap-3 py-4 md:gap-4">
                    <ProductImage
                      product={{ name: item.productName, imageUrls: item.product.imageUrls, stock: 1 }}
                      sizes="64px"
                      className="w-14 shrink-0 md:w-16"
                    />
                    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        {item.product.isActive ? (
                          <Link
                            href={`/products/${item.product.slug}`}
                            className="line-clamp-2 font-medium text-neutral-900 hover:underline"
                          >
                            {item.productName}
                          </Link>
                        ) : (
                          <p className="line-clamp-2 font-medium text-neutral-900">{item.productName}</p>
                        )}
                        <p className="text-sm text-neutral-600 tabular-nums">
                          {formatPeso(item.unitPriceCentavos)} × {item.quantity}
                        </p>
                      </div>
                      <p className="font-semibold text-neutral-900 tabular-nums">
                        {formatPeso(item.lineTotalCentavos)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-neutral-200 pt-4 text-sm">
                <span className="text-neutral-600">Subtotal</span>
                <span className="font-semibold text-neutral-900 tabular-nums">{formatPeso(mo.subtotalCentavos)}</span>
              </div>
            </section>
          ))}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <section aria-labelledby="total-title" className="space-y-3 rounded-xl bg-white p-4 shadow-sm md:p-6">
            <h2 id="total-title" className="text-lg font-semibold text-neutral-900">
              Summary
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-neutral-600">Shipping</dt>
                <dd className="text-neutral-900">Free</dd>
              </div>
              <div className="flex justify-between text-base font-semibold text-neutral-900">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatPeso(order.totalCentavos)}</dd>
              </div>
            </dl>
          </section>
          <section aria-labelledby="ship-title" className="space-y-2 rounded-xl bg-white p-4 text-sm shadow-sm md:p-6">
            <h2 id="ship-title" className="text-lg font-semibold text-neutral-900">
              Shipping to
            </h2>
            <p className="font-medium text-neutral-900">{order.shippingName}</p>
            <p className="whitespace-pre-line text-neutral-600">{order.shippingAddress}</p>
            <p className="text-neutral-600 tabular-nums">{formatPhMobile(order.shippingPhone)}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
