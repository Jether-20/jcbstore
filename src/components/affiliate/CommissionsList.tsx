import { StatusBadge } from "@/components/StatusBadge";

export type CommissionRow = { id: string; date: string; product: string; amount: string; status: string };

/** An affiliate's commissions: a table on desktop, stacked cards on mobile (US-25, docs/05 Tables). */
export function CommissionsList({ rows }: { rows: CommissionRow[] }) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
        <table className="w-full text-sm">
          <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
            <tr>
              <th scope="col" className="px-4 py-3">
                Date
              </th>
              <th scope="col" className="px-4 py-3">
                Product
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Amount
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3 whitespace-nowrap text-neutral-600">{row.date}</td>
                <td className="px-4 py-3 text-neutral-900">{row.product}</td>
                <td className="px-4 py-3 text-right font-medium text-neutral-900 tabular-nums">{row.amount}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={row.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="space-y-1 rounded-xl bg-white p-4 shadow-sm">
            <p className="font-medium text-neutral-900">{row.product}</p>
            <p className="text-sm text-neutral-600">{row.date}</p>
            <div className="flex items-center justify-between gap-3 pt-1">
              <StatusBadge status={row.status} />
              <span className="font-medium text-neutral-900 tabular-nums">{row.amount}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
