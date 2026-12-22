import { Clock, Send, Wallet } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import type { PayoutRequestState } from "@/server/payout-request";
import { PAYOUTS_LISTED, type getPayoutOverview } from "@/server/services/payouts";
import { EmptyState } from "@/components/EmptyState";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { RequestPayoutButton } from "./RequestPayoutButton";

type Props = {
  overview: Awaited<ReturnType<typeof getPayoutOverview>>;
  /** "earnings" for merchants, "commissions" for affiliates. */
  itemWord: string;
  action: (prev: PayoutRequestState, formData: FormData) => Promise<PayoutRequestState>;
};

/**
 * The payouts page shared by merchants and affiliates (US-30, FR-MER-08, FR-AFF-09): the approved,
 * unpaid balance, the GCash number, a request button and past requests.
 */
export function PayoutsView({ overview, itemWord, action }: Props) {
  const { balance, gcashNumber, minPayoutCentavos, hasOpenRequest, payouts } = overview;
  const minimum = formatPeso(minPayoutCentavos);
  const rows = payouts.map((p) => ({
    id: p.id,
    requested: formatDateTime(p.requestedAt),
    amount: formatPeso(p.amountCentavos),
    gcashNumber: p.gcashNumber,
    status: p.status,
    paid: p.paidAt ? formatDateTime(p.paidAt) : "—",
    reference: p.reference ?? "—",
    // US-42: a cancelled request shows the admin's reason in place of the reference.
    cancelReason: p.cancelReason,
  }));

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Payouts</h1>
        <p className="text-sm text-neutral-600">
          Approved {itemWord} can be requested as a payout once they reach {minimum}. An admin sends the money to your
          GCash.
        </p>
      </div>

      <section aria-labelledby="balance" className="space-y-4">
        <h2 id="balance" className="sr-only">
          Balance
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <StatCard
            label="Approved balance"
            value={formatPeso(balance.centavos)}
            hint={`${balance.count} approved ${balance.count === 1 ? "item" : "items"} not yet requested`}
          />
          <StatCard label="GCash number" value={gcashNumber} hint="Payouts go to this number" />
        </div>

        {hasOpenRequest ? (
          <p className="flex items-center gap-2 rounded-xl bg-info-50 px-4 py-3 text-sm text-info-800">
            <Clock className="size-4 shrink-0" aria-hidden />
            Your payout request is waiting for an admin. You can request again after it is paid.
          </p>
        ) : balance.centavos > 0 && balance.centavos < minPayoutCentavos ? (
          // US-35: below the minimum the button stays visible but disabled, with how much more is needed.
          <div className="flex flex-col items-start gap-2">
            <Button disabled aria-describedby="payout-minimum">
              <Send aria-hidden />
              Request payout
            </Button>
            <p id="payout-minimum" className="text-sm text-neutral-600">
              {formatPeso(minPayoutCentavos - balance.centavos)} more needed to reach the {minimum} minimum payout.
            </p>
          </div>
        ) : balance.centavos > 0 ? (
          <RequestPayoutButton
            action={action}
            expectedCentavos={balance.centavos}
            amount={formatPeso(balance.centavos)}
            items={balance.count}
            gcashNumber={gcashNumber}
          />
        ) : (
          <p className="text-sm text-neutral-600">
            Nothing to request yet. {itemWord.charAt(0).toUpperCase() + itemWord.slice(1)} are approved after the return
            window of their delivered orders.
          </p>
        )}
      </section>

      <section aria-labelledby="history" className="space-y-3">
        <h2 id="history" className="text-lg font-semibold">
          Payout requests
        </h2>
        {rows.length === 0 ? (
          <div className="rounded-xl bg-white shadow-sm">
            <EmptyState icon={Wallet} message="No payout requests yet." />
          </div>
        ) : (
          <>
            {/* Desktop: a table (docs/05 Tables). */}
            <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
              <table className="w-full text-sm">
                <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Requested
                    </th>
                    <th scope="col" className="px-4 py-3">
                      GCash number
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Amount
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Paid
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Reference
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 whitespace-nowrap text-neutral-600">{row.requested}</td>
                      <td className="px-4 py-3 text-neutral-900 tabular-nums">{row.gcashNumber}</td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-neutral-600">{row.paid}</td>
                      <td className="px-4 py-3 break-words text-neutral-600 tabular-nums">
                        {row.status === "CANCELLED" ? `Cancelled: ${row.cancelReason ?? "—"}` : row.reference}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: stacked cards. */}
            <ul className="space-y-3 md:hidden">
              {rows.map((row) => (
                <li key={row.id} className="space-y-1 rounded-xl bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
                    <StatusBadge status={row.status} />
                  </div>
                  <p className="text-sm text-neutral-600">Requested {row.requested}</p>
                  <p className="text-sm text-neutral-600">GCash {row.gcashNumber}</p>
                  {row.status === "PAID" && (
                    <p className="text-sm text-neutral-600">
                      Paid {row.paid} · Reference {row.reference}
                    </p>
                  )}
                  {row.status === "CANCELLED" && (
                    <p className="text-sm break-words text-neutral-600">Cancelled: {row.cancelReason ?? "—"}</p>
                  )}
                </li>
              ))}
            </ul>

            {rows.length === PAYOUTS_LISTED && (
              <p className="text-sm text-neutral-600">Showing your newest {PAYOUTS_LISTED} requests.</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
