import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { formatDateTime, parseId } from "@/lib/format";
import { requireMerchant } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { formatPhMobile } from "@/server/domain/phone";
import { getMerchantOrder } from "@/server/services/merchant-orders";
import { deliveredNotBefore } from "@/server/domain/fulfillment";
import { StatusBadge } from "@/components/StatusBadge";
import { AdvanceButton } from "./AdvanceButton";

export const metadata: Metadata = { title: "Order" };

/**
 * One of the merchant's own merchant orders (US-27, FR-MER-06): where to ship, what to pack, and
 * the next status. Another store's order is "not found".
 */
export default async function MerchantOrderPage(props: PageProps<"/merchant/orders/[id]">) {
  const { merchant } = await requireMerchant("/merchant/orders");
  const id = parseId((await props.params).id);
  const mo = id ? await getMerchantOrder(merchant.id, id) : null;
  if (!mo) notFound();

  const { order } = mo;
  // Rendered per request: the button opens once 24 hours have passed since shipping.
  const readyAt = deliveredNotBefore(mo.status, mo.shippedAt);
  const notBefore = readyAt ? formatDateTime(readyAt) : null;
  // A refunded order is not shipped any more: its address and phone are not shown (security review).
  const showContact = mo.status !== "REFUNDED";
  const timeline = [
    order.paidAt && `Paid ${formatDateTime(order.paidAt)}`,
    mo.shippedAt && `Shipped ${formatDateTime(mo.shippedAt)}`,
    mo.deliveredAt && `Delivered ${formatDateTime(mo.deliveredAt)}`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <Link
        href={`/merchant/orders?status=${mo.status.toLowerCase()}`}
        className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900 hover:underline"
      >
        <ChevronLeft className="size-4" aria-hidden />
        Orders
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold whitespace-nowrap text-neutral-900 tabular-nums">
            Order {order.orderNumber}
          </h1>
          {timeline.map((line) => (
            <p key={line as string} className="text-sm text-neutral-600">
              {line}
            </p>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={mo.status} />
          {(mo.status === "TO_SHIP" || mo.status === "SHIPPED") && (
            <AdvanceButton id={mo.id} from={mo.status} notBefore={notBefore} />
          )}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
        <section aria-labelledby="items" className="rounded-xl bg-white p-4 shadow-sm md:p-6">
          <h2 id="items" className="mb-3 font-semibold text-neutral-900">
            Items
          </h2>
          <ul className="divide-y divide-neutral-200">
            {mo.items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900">{item.productName}</p>
                  <p className="text-sm text-neutral-600 tabular-nums">
                    {formatPeso(item.unitPriceCentavos)} × {item.quantity}
                  </p>
                </div>
                <p className="font-medium text-neutral-900 tabular-nums">{formatPeso(item.lineTotalCentavos)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-between border-t border-neutral-200 pt-3 font-semibold text-neutral-900">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatPeso(mo.subtotalCentavos)}</span>
          </div>
        </section>

        <section aria-labelledby="ship-to" className="space-y-2 rounded-xl bg-white p-4 shadow-sm md:p-6">
          <h2 id="ship-to" className="font-semibold text-neutral-900">
            Ship to
          </h2>
          <p className="text-neutral-900">{order.shippingName}</p>
          {showContact ? (
            <>
              <p className="whitespace-pre-line text-neutral-700">{order.shippingAddress}</p>
              <p className="text-neutral-700 tabular-nums">{formatPhMobile(order.shippingPhone)}</p>
            </>
          ) : (
            <p className="text-sm text-neutral-600">The address and phone are hidden: this order was refunded.</p>
          )}
        </section>
      </div>
    </div>
  );
}
