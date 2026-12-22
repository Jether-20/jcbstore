import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, TriangleAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { formatPhMobile } from "@/server/domain/phone";
import { getSettings } from "@/lib/settings";
import { isReturnWindowClosed, refundEffect, returnWindowEnd, type RefundItem } from "@/server/domain/refund";
import { getAdminOrder } from "@/server/services/admin-orders";
import { StatusBadge } from "@/components/StatusBadge";
import { MarkDeliveredButton } from "./MarkDeliveredButton";
import { RecordRefundButton } from "./RecordRefundButton";
import { RefundOrderButton } from "./RefundOrderButton";

export async function generateMetadata(props: PageProps<"/admin/orders/[orderNumber]">): Promise<Metadata> {
  const { orderNumber } = await props.params;
  return { title: `Order ${orderNumber}` };
}

/**
 * Any order for the admin (US-39, FR-ADM-06, 09): customer, referral, each merchant order with its
 * dates, items and money split. A shipped merchant order can be marked delivered here, and a paid
 * order refunded (US-32), with a warning for money already paid out, until its return window
 * ends (US-44).
 */
export default async function AdminOrderPage(props: PageProps<"/admin/orders/[orderNumber]">) {
  await requireAdmin("/admin/orders");
  const { orderNumber } = await props.params;
  const [order, { returnWindowDays }] = await Promise.all([getAdminOrder(orderNumber), getSettings()]);
  if (!order) notFound();

  const dates = [
    `Placed ${formatDateTime(order.createdAt)}`,
    order.paidAt && `Paid ${formatDateTime(order.paidAt)}`,
    order.cancelledAt && `Cancelled ${formatDateTime(order.cancelledAt)}`,
    order.refundedAt &&
      [
        `Refunded ${formatDateTime(order.refundedAt)}`,
        // US-43: orders refunded before it have neither.
        order.refundedBy && `by ${order.refundedBy.name || order.refundedBy.email}`,
        order.refundReference && `· GCash reference ${order.refundReference}`,
      ]
        .filter(Boolean)
        .join(" "),
  ].filter(Boolean) as string[];

  // US-41: the payment arrived but could not be applied; the money waits to be returned.
  const needsRefund = order.status === "PENDING" && order.refundNeededAt !== null;

  const payoutItems = order.merchantOrders.flatMap((mo) =>
    [mo.earning, mo.commission].filter((item): item is RefundItem => item !== null),
  );
  const refund = refundEffect(payoutItems);
  const paidOut = refund.paidItems > 0 ? formatPeso(refund.paidCentavos) : null;
  // US-44: no refund once the return window has passed; the server checks the same rule again.
  const deliveredAts = order.merchantOrders.map((mo) => mo.deliveredAt);
  const windowEnd = returnWindowEnd(deliveredAts, returnWindowDays);
  const windowClosed = refund.released || isReturnWindowClosed(deliveredAts, returnWindowDays, new Date());

  return (
    <div className="space-y-6">
      <Link
        href="/admin/orders"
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
          {dates.map((line) => (
            <p key={line} className="text-sm text-neutral-600">
              {line}
            </p>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={needsRefund ? "NEEDS_REFUND" : order.status} />
          {needsRefund && order.refundDueCentavos !== null && (
            <RecordRefundButton orderNumber={order.orderNumber} amount={formatPeso(order.refundDueCentavos)} />
          )}
          {order.status === "PAID" && windowClosed && (
            <p className="text-sm text-neutral-600">
              {windowEnd ? `Return window ended ${formatDateTime(windowEnd)}.` : "Return window ended."} No refund.
            </p>
          )}
          {order.status === "PAID" && !windowClosed && (
            <RefundOrderButton
              orderNumber={order.orderNumber}
              total={formatPeso(order.totalCentavos)}
              paidOut={paidOut}
            />
          )}
        </div>
      </div>

      {needsRefund && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-danger-50 p-4 text-sm text-danger-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {`Payment of ${formatPeso(order.refundDueCentavos ?? 0)} received ${order.refundNeededAt ? formatDateTime(order.refundNeededAt) : ""} but the order could not be completed: ${order.refundNeededReason}. Nothing was sold and no stock was taken. Return the money to the customer in GCash, then record the refund.`}
          </span>
        </p>
      )}

      {order.status === "REFUNDED" && paidOut && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-50 p-4 text-sm text-warning-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {paidOut} was already paid out to merchants or affiliates before the refund. It stayed paid and was not
          reversed.
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
        <div className="space-y-4">
          {order.merchantOrders.map((mo) => (
            <section
              key={mo.id}
              aria-labelledby={`store-${mo.id}`}
              className="space-y-3 rounded-xl bg-white p-4 shadow-sm md:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id={`store-${mo.id}`} className="font-semibold text-neutral-900">
                  {mo.merchant.storeName}
                </h2>
                <div className="flex items-center gap-3">
                  <StatusBadge status={mo.status} />
                  {mo.status === "SHIPPED" && order.status === "PAID" && (
                    <MarkDeliveredButton id={mo.id} storeName={mo.merchant.storeName} />
                  )}
                </div>
              </div>
              {(mo.shippedAt || mo.deliveredAt) && (
                <p className="text-sm text-neutral-600">
                  {mo.shippedAt && `Shipped ${formatDateTime(mo.shippedAt)}`}
                  {mo.shippedAt && mo.deliveredAt && " · "}
                  {mo.deliveredAt && `Delivered ${formatDateTime(mo.deliveredAt)}`}
                </p>
              )}
              {(mo.earning || mo.commission) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-600">
                  {mo.earning && (
                    <span className="inline-flex items-center gap-2">
                      Merchant earning <span className="tabular-nums">{formatPeso(mo.earning.amountCentavos)}</span>
                      <StatusBadge status={mo.earning.status} />
                    </span>
                  )}
                  {mo.commission && (
                    <span className="inline-flex items-center gap-2">
                      Commission <span className="tabular-nums">{formatPeso(mo.commission.amountCentavos)}</span>
                      <StatusBadge status={mo.commission.status} />
                    </span>
                  )}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs font-medium text-neutral-600">
                    <tr>
                      <th scope="col" className="py-2 pr-4">
                        Item
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right">
                        Total
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right">
                        Fee
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right">
                        Commission
                      </th>
                      <th scope="col" className="py-2 text-right">
                        Merchant
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 tabular-nums">
                    {mo.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-4 text-neutral-900">
                          {item.productName}
                          <span className="block text-neutral-600">
                            {formatPeso(item.unitPriceCentavos)} × {item.quantity}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-right">{formatPeso(item.lineTotalCentavos)}</td>
                        {/* The split is locked at payment; an unpaid item has none yet. */}
                        <td className="py-2 pr-4 text-right text-neutral-600">
                          {item.platformFeeCentavos === null ? "—" : formatPeso(item.platformFeeCentavos)}
                        </td>
                        <td className="py-2 pr-4 text-right text-neutral-600">
                          {item.commissionCentavos === null ? "—" : formatPeso(item.commissionCentavos)}
                        </td>
                        <td className="py-2 text-right text-neutral-600">
                          {item.merchantEarningCentavos === null ? "—" : formatPeso(item.merchantEarningCentavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>

        <aside className="space-y-4">
          <section aria-labelledby="summary" className="space-y-2 rounded-xl bg-white p-4 shadow-sm md:p-6">
            <h2 id="summary" className="font-semibold text-neutral-900">
              Summary
            </h2>
            <div className="flex justify-between font-semibold text-neutral-900">
              <span>Total</span>
              <span className="tabular-nums">{formatPeso(order.totalCentavos)}</span>
            </div>
            <p className="text-sm text-neutral-600">Customer: {order.customer.email}</p>
            <p className="text-sm text-neutral-600">Referral: {order.affiliate?.code ?? "none"}</p>
          </section>
          <section aria-labelledby="ship-to" className="space-y-1 rounded-xl bg-white p-4 shadow-sm md:p-6">
            <h2 id="ship-to" className="font-semibold text-neutral-900">
              Ship to
            </h2>
            <p className="text-neutral-900">{order.shippingName}</p>
            <p className="whitespace-pre-line text-neutral-700">{order.shippingAddress}</p>
            <p className="text-neutral-700 tabular-nums">{formatPhMobile(order.shippingPhone)}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
