import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Package } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import { countCustomerOrders, listCustomerOrders, ORDERS_PER_PAGE } from "@/server/services/orders";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "My orders" };

const href = (page: number) => (page === 1 ? "/account/orders" : `/account/orders?page=${page}`);
const detailHref = (orderNumber: string) => `/account/orders/${encodeURIComponent(orderNumber)}`;

/** Order history (US-17, FR-ORD-09): the customer's own orders, newest first, 10 per page. */
export default async function OrdersPage(props: PageProps<"/account/orders">) {
  const user = await requireUser();
  const { page: rawPage } = await props.searchParams;
  const count = await countCustomerOrders(user.id);
  const pageCount = totalPages(count, ORDERS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(href(resolved.redirectTo));
  const orders = await listCustomerOrders(user.id, resolved.page);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-neutral-900">My orders</h1>
        {count > 0 && (
          <p className="text-sm text-neutral-600">
            {count} {count === 1 ? "order" : "orders"}
          </p>
        )}
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={Package} message="No orders yet.">
            <Button asChild>
              <Link href="/products">Start shopping</Link>
            </Button>
          </EmptyState>
        </div>
      ) : (
        <>
          {/* Desktop: a table (docs/05 Tables). */}
          <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
            <table className="w-full text-sm">
              <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Date
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Total
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">View</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {orders.map((order) => (
                  <tr key={order.orderNumber}>
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-neutral-900 tabular-nums">
                      {order.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-neutral-600">{formatDateTime(order.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex flex-wrap gap-1">
                        <StatusBadge status={order.status} />
                        {order._count.unappliedPayments > 0 && (
                          <StatusBadge status="NEEDS_REFUND" label="Refund in progress" />
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">
                      {formatPeso(order.totalCentavos)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={detailHref(order.orderNumber)} aria-label={`View order ${order.orderNumber}`}>
                          View
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: stacked cards. */}
          <ul className="space-y-3 md:hidden">
            {orders.map((order) => (
              <li key={order.orderNumber}>
                <Link
                  href={detailHref(order.orderNumber)}
                  className="flex items-center gap-3 rounded-xl bg-white p-4 shadow-sm"
                  aria-label={`View order ${order.orderNumber}`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium whitespace-nowrap text-neutral-900 tabular-nums">{order.orderNumber}</p>
                    <p className="text-sm text-neutral-600">{formatDateTime(order.createdAt)}</p>
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="inline-flex flex-wrap gap-1">
                        <StatusBadge status={order.status} />
                        {order._count.unappliedPayments > 0 && (
                          <StatusBadge status="NEEDS_REFUND" label="Refund in progress" />
                        )}
                      </span>
                      <span className="font-medium text-neutral-900 tabular-nums">
                        {formatPeso(order.totalCentavos)}
                      </span>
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
