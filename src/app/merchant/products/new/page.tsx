import type { Metadata } from "next";
import { requireMerchant } from "@/server/auth/session";
import { listCategoryOptions } from "@/lib/merchant-products";
import { getSettings } from "@/lib/settings";
import { formatPercent } from "@/lib/format";
import { bpsToInput } from "@/server/domain/money";
import { ProductForm } from "../ProductForm";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  await requireMerchant("/merchant/products/new");
  const [categories, settings] = await Promise.all([listCategoryOptions(), getSettings()]);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Add product</h1>
      <Card>
        <CardContent>
          <ProductForm
            categories={categories}
            commissionRange={`${formatPercent(settings.minCommissionBps)} to ${formatPercent(settings.maxCommissionBps)}`}
            initial={{
              name: "",
              description: "",
              categoryId: "",
              price: "",
              stock: "",
              commission: bpsToInput(settings.defaultCommissionBps),
              imageUrls: "[]",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
