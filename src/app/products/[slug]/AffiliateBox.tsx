import { Megaphone } from "lucide-react";
import { checkAffiliate, checkMerchant } from "@/server/auth/session";
import { getOrigin } from "@/lib/origin";
import { formatPercent } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { commissionPerUnit, referralLink } from "@/server/domain/affiliate";
import { CopyField } from "@/components/CopyField";

type Props = { slug: string; merchantId: string; priceCentavos: number; commissionRateBps: number };

/**
 * US-22 (docs/05 8.3): an approved affiliate's link for this product and what they earn per sale.
 * Not shown to anyone else, and not on the affiliate's own products: a merchant earns no
 * commission on their own products (docs/04 4.2).
 */
export async function AffiliateBox({ slug, merchantId, priceCentavos, commissionRateBps }: Props) {
  const { affiliate, decision } = await checkAffiliate();
  if (decision !== "allow" || !affiliate?.code) return null;
  const { merchant } = await checkMerchant();
  if (merchant?.id === merchantId) return null;

  const link = referralLink(await getOrigin(), `/products/${slug}`, affiliate.code);
  return (
    <section aria-labelledby="affiliate-box" className="space-y-3 rounded-xl border border-brand/30 bg-brand/5 p-4">
      <div className="flex items-start gap-3">
        <Megaphone className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
        <div>
          <h2 id="affiliate-box" className="font-semibold text-neutral-900">
            Earn {formatPeso(commissionPerUnit(priceCentavos, commissionRateBps))} per sale
          </h2>
          <p className="text-sm text-neutral-600">
            {formatPercent(commissionRateBps)} of each unit sold through your link.
          </p>
        </div>
      </div>
      <CopyField label="Your link for this product" value={link} />
    </section>
  );
}
