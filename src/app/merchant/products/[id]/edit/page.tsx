import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/server/auth/session";
import { getMerchantProduct, listCategoryOptions } from "@/lib/merchant-products";
import { getSettings } from "@/lib/settings";
import { formatPercent, parseId } from "@/lib/format";
import { bpsToInput, centavosToInput } from "@/server/domain/money";
import { ProductForm } from "../../ProductForm";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Edit product" };

// Only this merchant's own product: another merchant's product id is "not found", the same as a
// product that does not exist, so nothing about it is revealed.
export default async function EditProductPage(props: PageProps<"/merchant/products/[id]/edit">) {
  const { id: rawId } = await props.params;
  const { merchant } = await requireMerchant(`/merchant/products/${encodeURIComponent(rawId)}/edit`);
  const id = parseId(rawId);
  const product = id ? await getMerchantProduct(merchant.id, id) : null;
  if (!product) notFound();
  const [categories, settings] = await Promise.all([listCategoryOptions(), getSettings()]);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Edit product</h1>
      <Card>
        <CardContent>
          <ProductForm
            productId={product.id}
            categories={categories}
            commissionRange={`${formatPercent(settings.minCommissionBps)} to ${formatPercent(settings.maxCommissionBps)}`}
            initial={{
              name: product.name,
              description: product.description,
              categoryId: product.categoryId,
              price: centavosToInput(product.priceCentavos),
              stock: String(product.stock),
              commission: bpsToInput(product.commissionRateBps),
              imageUrls: JSON.stringify(product.imageUrls),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
