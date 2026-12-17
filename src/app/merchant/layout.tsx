import { MerchantNav } from "@/components/merchant/MerchantNav";
import { checkAffiliate, checkMerchant } from "@/server/auth/session";

// Dashboard layout for /merchant/* (docs/05 8.6). Each page and action still calls requireMerchant()
// itself (docs/04 Authorization), so access never depends on this layout. The sidebar is shown only
// to an approved merchant; anyone else is redirected by the page.
export default async function MerchantLayout({ children }: LayoutProps<"/merchant">) {
  const { merchant, decision } = await checkMerchant();
  if (decision !== "allow" || !merchant) return children;
  const isAffiliate = (await checkAffiliate()).decision === "allow";
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-8">
      <MerchantNav storeName={merchant.storeName} isAffiliate={isAffiliate} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
