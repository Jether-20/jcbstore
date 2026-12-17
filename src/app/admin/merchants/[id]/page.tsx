import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/server/auth/session";
import { getMerchantForAdmin } from "@/lib/merchants";
import { formatDate, parseId } from "@/lib/format";
import { formatPhMobile } from "@/server/domain/phone";
import { ReviewButtons } from "@/components/admin/ReviewActions";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Merchant application" };

// US-07: one merchant application in full. Admins may see the GCash number (NFR-SEC-08).
export default async function AdminMerchantPage(props: PageProps<"/admin/merchants/[id]">) {
  const { id: rawId } = await props.params;
  await requireAdmin(`/admin/merchants/${encodeURIComponent(rawId)}`);
  const id = parseId(rawId);
  const merchant = id ? await getMerchantForAdmin(id) : null;
  if (!merchant) notFound();

  const reasonLabel = merchant.status === "SUSPENDED" ? "Suspension reason" : "Rejection reason";
  const rows: [string, React.ReactNode][] = [
    ["Owner", `${merchant.user.name} (${merchant.user.email})`],
    ["Store link", `/store/${merchant.slug}`],
    ["Description", merchant.description],
    ["Contact number", formatPhMobile(merchant.contactNumber)],
    ["GCash payout number", formatPhMobile(merchant.gcashNumber)],
    ["Applied", formatDate(merchant.createdAt)],
  ];
  if (merchant.approvedAt) rows.push(["Approved", formatDate(merchant.approvedAt)]);
  if (merchant.reviewedAt) {
    rows.push([
      "Last decision",
      `${formatDate(merchant.reviewedAt)}${merchant.reviewedBy ? ` by ${merchant.reviewedBy.name}` : ""}`,
    ]);
  }
  if (merchant.rejectionReason) rows.push([reasonLabel, merchant.rejectionReason]);

  return (
    <div className="space-y-6">
      <Link
        href={`/admin/merchants?status=${merchant.status.toLowerCase()}`}
        className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Merchants
      </Link>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">{merchant.storeName}</h1>
            <StatusBadge status={merchant.status} />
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
            kind="merchant"
            id={merchant.id}
            name={merchant.storeName}
            status={merchant.status}
            seen={merchant.updatedAt.toISOString()}
          />
        </CardContent>
      </Card>
    </div>
  );
}
