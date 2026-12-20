import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { listPayoutsForAdmin, OPEN_PAYOUTS_LISTED, PAID_PAYOUTS_LISTED } from "@/server/services/admin-payouts";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { MarkPaidButton } from "./MarkPaidButton";

export const metadata: Metadata = { title: "Payouts" };

const TYPE_LABEL = { MERCHANT: "Merchant", AFFILIATE: "Affiliate" } as const;

type Row = Awaited<ReturnType<typeof listPayoutsForAdmin>>["open"][number];

const view = (p: Row) => ({
  ...p,
  type: TYPE_LABEL[p.payeeType],
  amount: formatPeso(p.amountCentavos),
  requested: formatDateTime(p.requestedAt),
  paid: p.paidAt ? formatDateTime(p.paidAt) : "—",
});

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
  const { open, paid } = await listPayoutsForAdmin();
  const openRows = open.map(view);
  const paidRows = paid.map(view);
  const openTotal = open.reduce((sum, p) => sum + p.amountCentavos, 0);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Payouts</h1>
        <p className="text-sm text-neutral-600">
          Send each request in GCash, then mark it as paid with the reference number. The merchant or affiliate sees it
          on their Payouts page.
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
                      <span className="sr-only">Mark as paid</span>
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
                      <td className="px-4 py-3 text-neutral-900 tabular-nums">{row.gcashNumber}</td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                      <td className="px-4 py-3 text-right">
                        <MarkPaidButton
                          payoutId={row.id}
                          payee={row.payee}
                          amount={row.amount}
                          gcashNumber={row.gcashNumber}
                        />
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
                  <MarkPaidButton
                    payoutId={row.id}
                    payee={row.payee}
                    amount={row.amount}
                    gcashNumber={row.gcashNumber}
                  />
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
    </div>
  );
}
