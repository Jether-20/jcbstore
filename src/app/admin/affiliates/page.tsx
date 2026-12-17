import type { Metadata } from "next";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { requireAdmin } from "@/server/auth/session";
import type { ProfileStatus } from "@/server/domain/merchant";
import { AFFILIATE_STATUSES, countAffiliatesByStatus, listAffiliatesByStatus } from "@/lib/affiliates";
import { formatDate } from "@/lib/format";
import { statusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";
import { ReviewMenu } from "@/components/admin/ReviewActions";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Affiliates" };

const EMPTY: Record<ProfileStatus, string> = {
  PENDING: "No pending applications.",
  APPROVED: "No approved affiliates yet.",
  REJECTED: "No rejected applications.",
  SUSPENDED: "No suspended affiliates.",
};

/** "?status=approved" → APPROVED; anything else → PENDING. */
function parseStatus(value: string | string[] | undefined): ProfileStatus {
  const upper = typeof value === "string" ? value.toUpperCase() : "";
  return (AFFILIATE_STATUSES as string[]).includes(upper) ? (upper as ProfileStatus) : "PENDING";
}

// US-21 (FR-ADM-02): admins review affiliate applications and approve, reject, suspend or reactivate.
export default async function AdminAffiliatesPage(props: PageProps<"/admin/affiliates">) {
  await requireAdmin("/admin/affiliates");
  const status = parseStatus((await props.searchParams).status);
  const [counts, affiliates] = await Promise.all([countAffiliatesByStatus(), listAffiliatesByStatus(status)]);
  // Pending rows show when they applied; the others when they were last changed.
  const dateLabel = status === "PENDING" ? "Applied" : "Updated";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Affiliates</h1>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {AFFILIATE_STATUSES.map((s) => {
          const active = s === status;
          return (
            <Link
              key={s}
              href={`/admin/affiliates?status=${s.toLowerCase()}`}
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
        {affiliates.length === 0 ? (
          <EmptyState icon={Megaphone} message={EMPTY[status]} />
        ) : (
          <>
            <Table className="hidden md:table">
              <TableHeader className="bg-neutral-100">
                <TableRow className="border-neutral-200 hover:bg-transparent">
                  <TableHead className="px-4 text-xs font-medium text-neutral-600">Affiliate</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Code</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">{dateLabel}</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Status</TableHead>
                  <TableHead className="w-12 px-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {affiliates.map((a) => (
                  <TableRow key={a.id} className="border-neutral-200">
                    <TableCell className="px-4">
                      <Link href={`/admin/affiliates/${a.id}`} className="font-medium hover:underline">
                        {a.user.name}
                      </Link>
                      <span className="block text-xs text-neutral-600">{a.user.email}</span>
                    </TableCell>
                    <TableCell className="font-mono text-sm">{a.code ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">
                      {formatDate(status === "PENDING" ? a.createdAt : a.updatedAt)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={a.status} />
                    </TableCell>
                    <TableCell className="px-4 text-right">
                      <ReviewMenu
                        kind="affiliate"
                        id={a.id}
                        name={a.user.name}
                        status={a.status}
                        seen={a.updatedAt.toISOString()}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <ul className="divide-y divide-neutral-200 md:hidden" aria-label="Affiliates">
              {affiliates.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 space-y-1">
                    <Link href={`/admin/affiliates/${a.id}`} className="block truncate font-medium hover:underline">
                      {a.user.name}
                    </Link>
                    <p className="truncate text-xs text-neutral-600">
                      {a.user.email}
                      {a.code ? ` · ${a.code}` : ""}
                    </p>
                    <p className="text-xs text-neutral-600 tabular-nums">
                      {dateLabel} {formatDate(status === "PENDING" ? a.createdAt : a.updatedAt)}
                    </p>
                  </div>
                  <ReviewMenu
                    kind="affiliate"
                    id={a.id}
                    name={a.user.name}
                    status={a.status}
                    seen={a.updatedAt.toISOString()}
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
