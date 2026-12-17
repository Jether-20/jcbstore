import type { Metadata } from "next";
import Link from "next/link";
import { Store } from "lucide-react";
import { requireAdmin } from "@/server/auth/session";
import type { ProfileStatus } from "@/server/domain/merchant";
import { countMerchantsByStatus, listMerchantsByStatus, MERCHANT_STATUSES } from "@/lib/merchants";
import { formatDate } from "@/lib/format";
import { statusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";
import { ReviewMenu } from "@/components/admin/ReviewActions";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Merchants" };

const EMPTY: Record<ProfileStatus, string> = {
  PENDING: "No pending applications.",
  APPROVED: "No approved merchants yet.",
  REJECTED: "No rejected applications.",
  SUSPENDED: "No suspended merchants.",
};

/** "?status=approved" → APPROVED; anything else → PENDING. */
function parseStatus(value: string | string[] | undefined): ProfileStatus {
  const upper = typeof value === "string" ? value.toUpperCase() : "";
  return (MERCHANT_STATUSES as string[]).includes(upper) ? (upper as ProfileStatus) : "PENDING";
}

// US-07 (FR-ADM-01): admins review merchant applications and approve, reject, suspend or reactivate.
export default async function AdminMerchantsPage(props: PageProps<"/admin/merchants">) {
  await requireAdmin("/admin/merchants");
  const status = parseStatus((await props.searchParams).status);
  const [counts, merchants] = await Promise.all([countMerchantsByStatus(), listMerchantsByStatus(status)]);
  // Pending rows show when they applied; the others when they were last changed.
  const dateLabel = status === "PENDING" ? "Applied" : "Updated";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Merchants</h1>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {MERCHANT_STATUSES.map((s) => {
          const active = s === status;
          return (
            <Link
              key={s}
              href={`/admin/merchants?status=${s.toLowerCase()}`}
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

      <Card className="overflow-hidden py-0">
        {merchants.length === 0 ? (
          <EmptyState icon={Store} message={EMPTY[status]} />
        ) : (
          <>
            <Table className="hidden md:table">
              <TableHeader className="bg-neutral-100">
                <TableRow className="border-neutral-200 hover:bg-transparent">
                  <TableHead className="px-4 text-xs font-medium text-neutral-600">Store</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Owner</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">{dateLabel}</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Status</TableHead>
                  <TableHead className="w-12 px-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {merchants.map((m) => (
                  <TableRow key={m.id} className="border-neutral-200">
                    <TableCell className="px-4 font-medium">
                      <Link href={`/admin/merchants/${m.id}`} className="hover:underline">
                        {m.storeName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {m.user.name}
                      <span className="block text-xs text-neutral-600">{m.user.email}</span>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatDate(status === "PENDING" ? m.createdAt : m.updatedAt)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={m.status} />
                    </TableCell>
                    <TableCell className="px-4 text-right">
                      <ReviewMenu
                        kind="merchant"
                        id={m.id}
                        name={m.storeName}
                        status={m.status}
                        seen={m.updatedAt.toISOString()}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <ul className="divide-y divide-neutral-200 md:hidden" aria-label="Merchants">
              {merchants.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 space-y-1">
                    <Link href={`/admin/merchants/${m.id}`} className="block truncate font-medium hover:underline">
                      {m.storeName}
                    </Link>
                    <p className="truncate text-xs text-neutral-600">
                      {m.user.name} · {m.user.email}
                    </p>
                    <p className="text-xs text-neutral-600 tabular-nums">
                      {dateLabel} {formatDate(status === "PENDING" ? m.createdAt : m.updatedAt)}
                    </p>
                  </div>
                  <ReviewMenu
                    kind="merchant"
                    id={m.id}
                    name={m.storeName}
                    status={m.status}
                    seen={m.updatedAt.toISOString()}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
