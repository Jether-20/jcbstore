import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Package } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { statusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";
import { requireMerchant } from "@/server/auth/session";
import { ORDER_TABS, parseOrderTab, type OrderTab } from "@/server/domain/fulfillment";
import { formatPeso } from "@/server/domain/money";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import {
  countMerchantOrdersByStatus,
  listMerchantOrders,
  MERCHANT_ORDERS_PER_PAGE,
} from "@/server/services/merchant-orders";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Orders" };

const EMPTY: Record<OrderTab, string> = {
  TO_SHIP: "No orders to ship. Paid orders show here.",
  SHIPPED: "No shipped orders.",
  DELIVERED: "No delivered orders yet.",
  REFUNDED: "No refunded orders.",
};

const listHref = (status: OrderTab, page = 1) =>
  `/merchant/orders?status=${status.toLowerCase()}${page > 1 ? `&page=${page}` : ""}`;

/** The merchant's own orders by status, newest first, 10 per page (US-27, FR-MER-06). */
export default async function MerchantOrdersPage(props: PageProps<"/merchant/orders">) {
  const { merchant } = await requireMerchant("/merchant/orders");
  const params = await props.searchParams;
  const status = parseOrderTab(params.status);
  const counts = await countMerchantOrdersByStatus(merchant.id);
  const pageCount = totalPages(counts[status], MERCHANT_ORDERS_PER_PAGE);
  const resolved = resolvePage(params.page, pageCount);
  if ("redirectTo" in resolved) redirect(listHref(status, resolved.redirectTo));
  const orders = await listMerchantOrders(merchant.id, status, resolved.page);

  const rows = orders.map((mo) => ({
    id: mo.id,
    href: `/merchant/orders/${mo.id}`,
    orderNumber: mo.order.orderNumber,
    paid: mo.order.paidAt ? formatDateTime(mo.order.paidAt) : "—",
    customer: mo.order.shippingName,
    items: `${mo._count.items} ${mo._count.items === 1 ? "item" : "items"}`,
    subtotal: formatPeso(mo.subtotalCentavos),
    status: mo.status,
  }));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Orders</h1>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {ORDER_TABS.map((s) => {
          const active = s === status;
          return (
            <Link
              key={s}
              href={listHref(s)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                active
                  ? "border-transparent bg-primary-50 text-primary-700"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100",
              )}
            >
              {statusLabel(s)}
              <span className="tabular-nums">{counts[s]}</span>
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={Package} message={EMPTY[status]} />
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
                    Paid
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Items
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Subtotal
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
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-neutral-900 tabular-nums">
                      {row.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-neutral-600">{row.paid}</td>
                    <td className="px-4 py-3 text-neutral-900">{row.customer}</td>
                    <td className="px-4 py-3 text-neutral-600">{row.items}</td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.subtotal}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.status} />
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

          {/* Mobile: stacked cards. */}
          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={row.href}
                  className="flex items-center gap-3 rounded-xl bg-white p-4 shadow-sm"
                  aria-label={`View order ${row.orderNumber}`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium whitespace-nowrap text-neutral-900 tabular-nums">{row.orderNumber}</p>
                    <p className="text-sm text-neutral-600">
                      {row.customer} · {row.items}
                    </p>
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <StatusBadge status={row.status} />
                      <span className="font-medium text-neutral-900 tabular-nums">{row.subtotal}</span>
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-neutral-600" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>

          <Pagination page={resolved.page} pageCount={pageCount} hrefFor={(p) => listHref(status, p)} />
        </>
      )}
    </div>
  );
}
