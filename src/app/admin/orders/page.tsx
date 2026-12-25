import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Package, TriangleAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import { ADMIN_ORDERS_PER_PAGE, countAllOrders, listAllOrders } from "@/server/services/admin-orders";
import { listFailedPayments, listOpenUnappliedPayments } from "@/server/services/unapplied-payments";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Orders" };

const href = (page: number) => (page === 1 ? "/admin/orders" : `/admin/orders?page=${page}`);
const detailHref = (orderNumber: string) => `/admin/orders/${encodeURIComponent(orderNumber)}`;

/** All orders, newest first, 10 per page (US-39, FR-ADM-06). */
export default async function AdminOrdersPage(props: PageProps<"/admin/orders">) {
  await requireAdmin("/admin/orders");
  const { page: rawPage } = await props.searchParams;
  const count = await countAllOrders();
  const pageCount = totalPages(count, ADMIN_ORDERS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(href(resolved.redirectTo));
  const [orders, needingRefund, failed] = await Promise.all([
    listAllOrders(resolved.page),
    listOpenUnappliedPayments(),
    listFailedPayments(),
  ]);

  const rows = orders.map((o) => ({
    orderNumber: o.orderNumber,
    href: detailHref(o.orderNumber),
    date: formatDateTime(o.createdAt),
    customer: o.shippingName,
    stores: `${o._count.merchantOrders} ${o._count.merchantOrders === 1 ? "store" : "stores"}`,
    total: formatPeso(o.totalCentavos),
    status: o.status,
    // US-41: a payment received for it waits to be returned.
    needsRefund: o._count.unappliedPayments > 0,
  }));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Orders</h1>
        {count > 0 && (
          <p className="text-sm text-neutral-600">
            {count} {count === 1 ? "order" : "orders"}
          </p>
        )}
      </div>

      {needingRefund.length > 0 && (
        <section
          id="needs-refund"
          aria-labelledby="needs-refund-heading"
          className="space-y-3 rounded-xl bg-danger-50 p-4 text-danger-800"
        >
          <h2 id="needs-refund-heading" className="flex items-center gap-2 font-semibold">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            Needs refund ({needingRefund.length})
          </h2>
          <p className="text-sm">
            Payments received that could not be applied (stock ran out, product no longer on sale, a different amount,
            or the order was no longer waiting for payment). Return each one in GCash, then record the refund on the
            order. For a simulated payment no real money was received: do not send GCash.
          </p>
          <ul className="space-y-2">
            {needingRefund.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="tabular-nums">
                  <Link href={detailHref(p.orderNumber)} className="font-medium underline">
                    {p.orderNumber}
                  </Link>{" "}
                  · {formatPeso(p.amountCentavos)} to return · received {formatDateTime(p.receivedAt)}
                  {p.simulated && " · simulated, no real money"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {failed.total > 0 && (
        <section
          id="failed-payments"
          aria-labelledby="failed-payments-heading"
          className="space-y-3 rounded-xl bg-warning-50 p-4 text-warning-800"
        >
          <h2 id="failed-payments-heading" className="flex items-center gap-2 font-semibold">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            Payments to check ({failed.total})
          </h2>
          <p className="text-sm">
            These payments were reported as paid but could not be processed, and no refund is recorded for them. The
            payment provider sends each one again, and it leaves this list once it works. If one stays, look it up with
            the provider by its checkout id. A simulated payment is not sent again and needs nothing.
            {failed.total > failed.payments.length && ` Showing the oldest ${failed.payments.length}.`}
          </p>
          <ul className="space-y-2">
            {failed.payments.map((p) => (
              <li key={p.eventId} className="text-sm">
                <p className="tabular-nums">
                  <span className="font-medium">{formatPeso(p.amountCentavos)}</span> · received{" "}
                  {formatDateTime(p.receivedAt)} · {p.error}
                  {p.orderNumber && (
                    <>
                      {" · "}
                      <Link href={detailHref(p.orderNumber)} className="font-medium underline">
                        {p.orderNumber}
                      </Link>
                    </>
                  )}
                  {p.simulated && " · simulated, no real money"}
                </p>
                <p className="text-xs break-all">
                  Checkout {p.checkoutId} · event {p.eventId}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={Package} message="No orders yet." />
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
            <table className="w-full text-sm">
              <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Placed
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Stores
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Total
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">View</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {rows.map((row) => (
                  <tr key={row.orderNumber}>
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-neutral-900 tabular-nums">
                      {row.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-neutral-600">{row.date}</td>
                    <td className="px-4 py-3 text-neutral-900">{row.customer}</td>
                    <td className="px-4 py-3 text-neutral-600">{row.stores}</td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.total}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex flex-wrap gap-1">
                        <StatusBadge status={row.status} />
                        {row.needsRefund && <StatusBadge status="NEEDS_REFUND" />}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={row.href} aria-label={`View order ${row.orderNumber}`}>
                          View
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.orderNumber}>
                <Link
                  href={row.href}
                  className="flex items-center gap-3 rounded-xl bg-white p-4 shadow-sm"
                  aria-label={`View order ${row.orderNumber}`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium whitespace-nowrap text-neutral-900 tabular-nums">{row.orderNumber}</p>
                    <p className="text-sm text-neutral-600">
                      {row.customer} · {row.date}
                    </p>
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="inline-flex flex-wrap gap-1">
                        <StatusBadge status={row.status} />
                        {row.needsRefund && <StatusBadge status="NEEDS_REFUND" />}
                      </span>
                      <span className="font-medium text-neutral-900 tabular-nums">{row.total}</span>
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-neutral-600" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>

          <Pagination page={resolved.page} pageCount={pageCount} hrefFor={href} />
        </>
      )}
    </div>
  );
}
