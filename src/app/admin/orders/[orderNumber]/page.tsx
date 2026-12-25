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
import { isSimulatedCheckoutId } from "@/server/payments/simulated";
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

  // US-41: payments received that could not be applied; open ones wait to be returned.
  const openPayments = order.unappliedPayments.filter((p) => p.refundedAt === null);
  const simulated = isSimulatedCheckoutId(order.paymongoCheckoutId ?? "");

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
          <StatusBadge status={order.status} />
          {openPayments.length > 0 && <StatusBadge status="NEEDS_REFUND" />}
          {order.status === "PAID" && windowClosed && (
            <p className="text-sm text-neutral-600">
              {windowEnd ? `Return window ended ${formatDateTime(windowEnd)}.` : "Return window ended."} No refund.
            </p>
          )}
          {/* Always rendered: the dialog's check can refresh this page, and an open dialog must stay to
              show why the order cannot be refunded. */}
          <RefundOrderButton
            orderNumber={order.orderNumber}
            total={formatPeso(order.totalCentavos)}
            paidOut={paidOut}
            refundable={order.status === "PAID" && !windowClosed}
          />
        </div>
      </div>

      {order.unappliedPayments.length > 0 && (
        <section aria-labelledby="unapplied" className="space-y-3 rounded-xl bg-white p-4 shadow-sm md:p-6">
          <h2 id="unapplied" className="text-lg font-semibold text-neutral-900">
            Payments to return
          </h2>
          <p className="text-sm text-neutral-600">
            These payments arrived but could not be applied to the order, so nothing was sold for them.{" "}
            {simulated
              ? "They are simulated: no real money was received, so do not send GCash. Record each refund with a test reference."
              : "Return each one to the customer in GCash, then record the refund."}
          </p>
          <ul className="divide-y divide-neutral-200">
            {order.unappliedPayments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-neutral-900 tabular-nums">
                    {formatPeso(p.amountCentavos)} received {formatDateTime(p.receivedAt)}
                  </p>
                  <p className="text-neutral-600">{p.detail}</p>
                  <p className="text-xs break-all text-neutral-600">Payment event {p.eventId}</p>
                  {p.refundedAt && (
                    <p className="text-neutral-600">
                      {`Returned ${formatDateTime(p.refundedAt)}${p.refundedBy ? ` by ${p.refundedBy.name || p.refundedBy.email}` : ""} · GCash reference ${p.refundReference}`}
                    </p>
                  )}
                </div>
                {/* Always rendered, like RefundOrderButton: an open dialog must stay to show its reason. */}
                <RecordRefundButton
                  paymentId={p.id}
                  amount={formatPeso(p.amountCentavos)}
                  simulated={simulated}
                  refundable={!p.refundedAt}
                />
              </li>
            ))}
          </ul>
        </section>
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
