import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { requireAffiliate } from "@/server/auth/session";
import { getOrigin } from "@/lib/origin";
import { referralLink } from "@/server/domain/affiliate";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import {
  commissionRows,
  COMMISSIONS_PER_PAGE,
  countCommissions,
  listCommissions,
} from "@/server/services/affiliate-dashboard";
import { CommissionsList } from "@/components/affiliate/CommissionsList";
import { CopyField } from "@/components/CopyField";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";

export const metadata: Metadata = { title: "Commissions" };

const href = (page: number) => (page === 1 ? "/affiliate/commissions" : `/affiliate/commissions?page=${page}`);

/** The affiliate's own commissions, newest first, 10 per page (US-25, US-30, FR-AFF-08). */
export default async function AffiliateCommissionsPage(props: PageProps<"/affiliate/commissions">) {
  const { affiliate } = await requireAffiliate();
  const { page: rawPage } = await props.searchParams;

  const count = await countCommissions(affiliate.id);
  const pageCount = totalPages(count, COMMISSIONS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(href(resolved.redirectTo));
  const rows = commissionRows(await listCommissions(affiliate.id, resolved.page));
  const storeLink = affiliate.code ? referralLink(await getOrigin(), "/", affiliate.code) : null;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Commissions</h1>
        <p className="text-sm text-neutral-600">
          Pending commissions are approved after the return window of their delivered orders, then you can request them
          as a payout.
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={Wallet} message="No commissions yet. Share your link to start earning.">
            {storeLink && (
              <div className="w-full max-w-md text-left">
                <CopyField label="Copy your store link" value={storeLink} />
              </div>
            )}
          </EmptyState>
        </div>
      ) : (
        <>
          <CommissionsList rows={rows} />
          <Pagination page={resolved.page} pageCount={pageCount} hrefFor={href} />
        </>
      )}
    </div>
  );
}
