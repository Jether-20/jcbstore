import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, Wallet } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/server/auth/session";
import { FAST_DELIVERY_HOURS, formatReturnWindow, MAX_APPROVABLE_LISTED } from "@/server/domain/earnings";
import { formatPeso } from "@/server/domain/money";
import type { SelfReferralSignal } from "@/server/domain/referral";
import { listApprovable, type ApprovableItem } from "@/server/services/earnings";
import { EmptyState } from "@/components/EmptyState";
import { ApproveAllButton, ApproveOneButton } from "./ApproveButtons";

export const metadata: Metadata = { title: "Earnings" };

const orderHref = (orderNumber: string) => `/admin/orders/${encodeURIComponent(orderNumber)}`;
const KIND_LABEL = { EARNING: "Merchant earning", COMMISSION: "Commission" } as const;

const SIGNAL_LABEL: Record<SelfReferralSignal, string> = {
  PHONE: "same phone number",
  ADDRESS: "same address",
  DEVICE: "same device and network",
};

function Flag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-800">
      <CircleAlert className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}

function SelfReferralFlag({ signals }: { signals: SelfReferralSignal[] }) {
  return (
    <div className="space-y-1">
      <Flag>Possible self-referral</Flag>
      <p className="text-xs text-neutral-600">
        Buyer and affiliate: {signals.map((signal) => SIGNAL_LABEL[signal]).join(", ")}
      </p>
    </div>
  );
}

function approveLabel(item: ApprovableItem) {
  return `Approve ${KIND_LABEL[item.kind].toLowerCase()} of ${item.payee} for order ${item.orderNumber}`;
}

/**
 * Pending earnings and commissions past the return window, oldest delivery first (US-29,
 * FR-ADM-07). Fast deliveries (US-27 security review) and commissions whose buyer looks like the
 * affiliate (TS-12b) are flagged for a closer look.
 */
export default async function AdminEarningsPage() {
  await requireAdmin("/admin/earnings");
  const [items, { returnWindowDays }] = await Promise.all([listApprovable(), getSettings()]);

  const totalCentavos = items.reduce((sum, item) => sum + item.amountCentavos, 0);
  // Flagged items are approved one by one, after a closer look (US-29 security review).
  const bulk = items.filter((item) => !item.fastDelivery && item.selfReferral.length === 0);
  const rows = items.map((item) => ({
    ...item,
    key: `${item.kind}-${item.id}`,
    kindLabel: KIND_LABEL[item.kind],
    amount: formatPeso(item.amountCentavos),
    shipped: item.shippedAt ? formatDateTime(item.shippedAt) : "—",
    delivered: formatDateTime(item.deliveredAt),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Earnings</h1>
          <p className="text-sm text-neutral-600">
            Pending earnings and commissions of orders delivered at least {formatReturnWindow(returnWindowDays)} ago.
            Approved items can be requested as payouts.
          </p>
        </div>
        {bulk.length > 0 && (
          <ApproveAllButton
            earningIds={bulk.filter((i) => i.kind === "EARNING").map((i) => i.id)}
            commissionIds={bulk.filter((i) => i.kind === "COMMISSION").map((i) => i.id)}
            total={formatPeso(bulk.reduce((sum, item) => sum + item.amountCentavos, 0))}
            flagged={items.length - bulk.length}
          />
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={Wallet} message="Nothing to approve. Items show here once their return window ends." />
        </div>
      ) : (
        <>
          <p className="text-sm text-neutral-600">
            {rows.length} {rows.length === 1 ? "item" : "items"} · {formatPeso(totalCentavos)}
            {rows.length === MAX_APPROVABLE_LISTED && " · showing the oldest 100; approve these to see more"}
            {rows.some((r) => r.fastDelivery) &&
              ` · Fast delivery: marked delivered within ${FAST_DELIVERY_HOURS} hours of shipping, check and approve these one by one`}
            {rows.some((r) => r.selfReferral.length > 0) &&
              " · Possible self-referral: the buyer may be the affiliate with another account, check and approve these one by one"}
          </p>

          <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
            <table className="w-full text-sm">
              <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Item
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Shipped
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Delivered
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Approve</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-neutral-900">{row.payee}</p>
                      <p className="text-xs text-neutral-600">
                        {row.kindLabel}
                        {row.kind === "COMMISSION" && ` · ${row.storeName}`}
                      </p>
                      {row.selfReferral.length > 0 && <SelfReferralFlag signals={row.selfReferral} />}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <Link href={orderHref(row.orderNumber)} className="text-primary-700 hover:underline">
                        {row.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-neutral-600">{row.shipped}</td>
                    <td className="px-4 py-3 text-neutral-600">
                      <div className="space-y-1">
                        <p>{row.delivered}</p>
                        {row.fastDelivery && <Flag>Fast delivery</Flag>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                    <td className="px-4 py-3 text-right">
                      <ApproveOneButton kind={row.kind} id={row.id} label={approveLabel(row)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.key} className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-neutral-900">{row.payee}</p>
                    <p className="text-xs text-neutral-600">
                      {row.kindLabel}
                      {row.kind === "COMMISSION" && ` · ${row.storeName}`}
                    </p>
                  </div>
                  <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
                </div>
                <p className="text-sm tabular-nums">
                  <Link href={orderHref(row.orderNumber)} className="text-primary-700 hover:underline">
                    {row.orderNumber}
                  </Link>
                </p>
                <p className="text-sm text-neutral-600">
                  Shipped {row.shipped} · Delivered {row.delivered}
                </p>
                {row.selfReferral.length > 0 && <SelfReferralFlag signals={row.selfReferral} />}
                <div className="flex items-center justify-between gap-3">
                  {row.fastDelivery ? <Flag>Fast delivery</Flag> : <span />}
                  <ApproveOneButton kind={row.kind} id={row.id} label={approveLabel(row)} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
