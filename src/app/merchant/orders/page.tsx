import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Package } from "lucide-react";
import { statusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";
import { requireMerchant } from "@/server/auth/session";
import { ORDER_TABS, parseOrderTab, type OrderTab } from "@/server/domain/fulfillment";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import {
  countMerchantOrdersByStatus,
  listMerchantOrders,
  MERCHANT_ORDERS_PER_PAGE,
  merchantOrderRows,
} from "@/server/services/merchant-orders";
import { EmptyState } from "@/components/EmptyState";
import { MerchantOrdersTable } from "@/components/merchant/MerchantOrdersTable";
import { Pagination } from "@/components/Pagination";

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

  const rows = merchantOrderRows(orders);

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
          <MerchantOrdersTable rows={rows} />

          <Pagination page={resolved.page} pageCount={pageCount} hrefFor={(p) => listHref(status, p)} />
        </>
      )}
    </div>
  );
}
