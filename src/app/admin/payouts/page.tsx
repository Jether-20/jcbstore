import type { ReactNode } from "react";
import type { Metadata } from "next";
import { CircleAlert, Wallet } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import {
  CANCELLED_PAYOUTS_LISTED,
  listPayoutsForAdmin,
  OPEN_PAYOUTS_LISTED,
  PAID_PAYOUTS_LISTED,
} from "@/server/services/admin-payouts";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { MarkPaidButton } from "./MarkPaidButton";
import { CancelPayoutButton } from "./CancelPayoutButton";

export const metadata: Metadata = { title: "Payouts" };

const TYPE_LABEL = { MERCHANT: "Merchant", AFFILIATE: "Affiliate" } as const;

type Row = Awaited<ReturnType<typeof listPayoutsForAdmin>>["open"][number];

const view = (p: Row) => ({
  ...p,
  type: TYPE_LABEL[p.payeeType],
  amount: formatPeso(p.amountCentavos),
  requested: formatDateTime(p.requestedAt),
  paid: p.paidAt ? formatDateTime(p.paidAt) : "—",
  cancelled: p.cancelledAt ? formatDateTime(p.cancelledAt) : "—",
});

/** US-38 security review L1: the payee changed the GCash number within 7 days of this request. */
function GcashChangedFlag({ at }: { at: Date }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-800">
      <CircleAlert className="size-3.5" aria-hidden />
      GCash changed {formatDateTime(at)}
    </span>
  );
}

function Th({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <th scope="col" className={`px-4 py-3 ${right ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

/**
 * Payout requests (US-31, FR-ADM-08): open ones first, oldest first, each with a "Mark as paid"
 * button; then the newest paid ones with their GCash reference.
 */
export default async function AdminPayoutsPage() {
  await requireAdmin("/admin/payouts");
  const { open, paid, cancelled } = await listPayoutsForAdmin();
  const openRows = open.map(view);
  const paidRows = paid.map(view);
  const cancelledRows = cancelled.map(view);
  const openTotal = open.reduce((sum, p) => sum + p.amountCentavos, 0);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Payouts</h1>
        <p className="text-sm text-neutral-600">
          Send each request in GCash, then mark it as paid with the reference number. The merchant or affiliate sees it
          on their Payouts page. Cancel a request that cannot be paid; its items go back to the payee&rsquo;s balance.
          &ldquo;GCash changed&rdquo; means the merchant changed the number within 7 days of asking: check with them
          before paying.
        </p>
      </div>

      <section aria-labelledby="open-payouts" className="space-y-3">
        <h2 id="open-payouts" className="text-lg font-semibold">
          Open requests
        </h2>
        {openRows.length === 0 ? (
          <div className="rounded-xl bg-white shadow-sm">
            <EmptyState icon={Wallet} message="No open payout requests." />
          </div>
        ) : (
          <>
            <p className="text-sm text-neutral-600">
              {openRows.length} {openRows.length === 1 ? "request" : "requests"} · {formatPeso(openTotal)}
              {openRows.length === OPEN_PAYOUTS_LISTED && " · showing the oldest 100; pay these to see more"}
            </p>
            <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
              <table className="w-full text-sm">
                <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                  <tr>
                    <Th>Payee</Th>
                    <Th>Requested</Th>
                    <Th>GCash number</Th>
                    <Th right>Amount</Th>
                    <Th>
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {openRows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-neutral-900">{row.payee}</p>
                        <p className="text-xs text-neutral-600">{row.type}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-neutral-600">{row.requested}</td>
                      <td className="space-y-1 px-4 py-3 text-neutral-900 tabular-nums">
                        <p>{row.gcashNumber}</p>
                        {row.gcashChangedAt && <GcashChangedFlag at={row.gcashChangedAt} />}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <CancelPayoutButton payoutId={row.id} payee={row.payee} amount={row.amount} />
                          <MarkPaidButton
                            payoutId={row.id}
                            payee={row.payee}
                            amount={row.amount}
                            gcashNumber={row.gcashNumber}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 md:hidden">
              {openRows.map((row) => (
                <li key={row.id} className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-neutral-900">{row.payee}</p>
                      <p className="text-xs text-neutral-600">{row.type}</p>
                    </div>
                    <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
                  </div>
                  <p className="text-sm text-neutral-600">
                    Requested {row.requested} · GCash {row.gcashNumber}
                  </p>
                  {row.gcashChangedAt && <GcashChangedFlag at={row.gcashChangedAt} />}
                  <div className="flex gap-2">
                    <MarkPaidButton
                      payoutId={row.id}
                      payee={row.payee}
                      amount={row.amount}
                      gcashNumber={row.gcashNumber}
                    />
                    <CancelPayoutButton payoutId={row.id} payee={row.payee} amount={row.amount} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="paid-payouts" className="space-y-3">
        <h2 id="paid-payouts" className="text-lg font-semibold">
          Paid
        </h2>
        {paidRows.length === 0 ? (
          <div className="rounded-xl bg-white shadow-sm">
            <EmptyState icon={Wallet} message="No paid payouts yet." />
          </div>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
              <table className="w-full text-sm">
                <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                  <tr>
                    <Th>Payee</Th>
                    <Th>Paid</Th>
                    <Th>GCash number</Th>
                    <Th>Reference</Th>
                    <Th right>Amount</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {paidRows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-neutral-900">{row.payee}</p>
                        <p className="text-xs text-neutral-600">{row.type}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-neutral-600">{row.paid}</td>
                      <td className="px-4 py-3 text-neutral-900 tabular-nums">{row.gcashNumber}</td>
                      <td className="px-4 py-3 text-neutral-600 tabular-nums">{row.reference}</td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status="PAID" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 md:hidden">
              {paidRows.map((row) => (
                <li key={row.id} className="space-y-1 rounded-xl bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-neutral-900">{row.payee}</span>
                    <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
                  </div>
                  <p className="text-sm text-neutral-600">
                    {row.type} · Paid {row.paid}
                  </p>
                  <p className="text-sm text-neutral-600">
                    GCash {row.gcashNumber} · Reference {row.reference}
                  </p>
                </li>
              ))}
            </ul>
            {paidRows.length === PAID_PAYOUTS_LISTED && (
              <p className="text-sm text-neutral-600">Showing the newest {PAID_PAYOUTS_LISTED} paid payouts.</p>
            )}
          </>
        )}
      </section>
      {cancelledRows.length > 0 && (
        <section aria-labelledby="cancelled-payouts" className="space-y-3">
          <h2 id="cancelled-payouts" className="text-lg font-semibold">
            Cancelled
          </h2>
          <ul className="space-y-3">
            {cancelledRows.map((row) => (
              <li key={row.id} className="space-y-1 rounded-xl bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-medium text-neutral-900">{row.payee}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
                    <StatusBadge status="CANCELLED" />
                  </div>
                </div>
                <p className="text-sm text-neutral-600">
                  {row.type} · Requested {row.requested} · Cancelled {row.cancelled}
                </p>
                <p className="text-sm break-words text-neutral-700">Reason: {row.cancelReason}</p>
              </li>
            ))}
          </ul>
          {cancelledRows.length === CANCELLED_PAYOUTS_LISTED && (
            <p className="text-sm text-neutral-600">Showing the newest {CANCELLED_PAYOUTS_LISTED}.</p>
          )}
        </section>
      )}
    </div>
  );
}
