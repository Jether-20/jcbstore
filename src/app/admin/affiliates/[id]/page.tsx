import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/server/auth/session";
import { getAffiliateForAdmin } from "@/lib/affiliates";
import { formatDate, parseId } from "@/lib/format";
import { formatPhMobile } from "@/server/domain/phone";
import { ReviewButtons } from "@/components/admin/ReviewActions";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Affiliate application" };

// US-21: one affiliate application in full. Admins may see the GCash number (NFR-SEC-08).
export default async function AdminAffiliatePage(props: PageProps<"/admin/affiliates/[id]">) {
  const { id: rawId } = await props.params;
  await requireAdmin(`/admin/affiliates/${encodeURIComponent(rawId)}`);
  const id = parseId(rawId);
  const affiliate = id ? await getAffiliateForAdmin(id) : null;
  if (!affiliate) notFound();

  const reasonLabel = affiliate.status === "SUSPENDED" ? "Suspension reason" : "Rejection reason";
  const rows: [string, React.ReactNode][] = [
    ["Email", affiliate.user.email],
    ["Referral code", affiliate.code ?? "Given when approved"],
    ["How they will promote", affiliate.promotionNote],
    ["GCash payout number", formatPhMobile(affiliate.gcashNumber)],
    ["Applied", formatDate(affiliate.createdAt)],
  ];
  if (affiliate.approvedAt) rows.push(["Approved", formatDate(affiliate.approvedAt)]);
  if (affiliate.reviewedAt) {
    rows.push([
      "Last decision",
      `${formatDate(affiliate.reviewedAt)}${affiliate.reviewedBy ? ` by ${affiliate.reviewedBy.name}` : ""}`,
    ]);
  }
  if (affiliate.rejectionReason) rows.push([reasonLabel, affiliate.rejectionReason]);

  return (
    <div className="space-y-6">
      <Link
        href={`/admin/affiliates?status=${affiliate.status.toLowerCase()}`}
        className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Affiliates
      </Link>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">{affiliate.user.name}</h1>
            <StatusBadge status={affiliate.status} />
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <dl className="grid gap-4 sm:grid-cols-[11rem_1fr]">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-sm font-medium text-neutral-600">{label}</dt>
                <dd className="break-words whitespace-pre-line">{value}</dd>
              </div>
            ))}
          </dl>
          <ReviewButtons
            kind="affiliate"
            id={affiliate.id}
            name={affiliate.user.name}
            status={affiliate.status}
            seen={affiliate.updatedAt.toISOString()}
          />
        </CardContent>
      </Card>
    </div>
  );
}
