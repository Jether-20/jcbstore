import { AffiliateNav } from "@/components/affiliate/AffiliateNav";
import { checkAffiliate, checkMerchant } from "@/server/auth/session";

// Dashboard layout for /affiliate/* (docs/05 8.7). Each page still calls requireAffiliate() itself
// (docs/04 Authorization), so access never depends on this layout. The sidebar is shown only to an
// approved affiliate; anyone else is redirected by the page.
export default async function AffiliateLayout({ children }: LayoutProps<"/affiliate">) {
  const { affiliate, decision } = await checkAffiliate();
  if (decision !== "allow" || !affiliate) return children;
  const isMerchant = (await checkMerchant()).decision === "allow";
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-8">
      <AffiliateNav code={affiliate.code} isMerchant={isMerchant} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
