import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import type { MerchantOrderRow } from "@/server/services/merchant-orders";

/**
 * The merchant's own orders as a table on desktop and stacked cards on mobile (US-27, docs/05
 * Tables). Used by the orders list and the dashboard's "Orders to ship" (US-28).
 */
export function MerchantOrdersTable({ rows }: { rows: MerchantOrderRow[] }) {
  return (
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
    </>
  );
}
