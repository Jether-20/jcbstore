import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { getProductBySlug } from "@/lib/products";
import { checkAffiliate } from "@/server/auth/session";
import { getAffiliateByUserId } from "@/lib/affiliate";
import { formatPercent } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { addToCartAction } from "@/lib/actions";
import { getOrigin } from "@/lib/origin";
import { ProductImage } from "@/components/ProductCard";
import { CopyField } from "@/components/CopyField";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export async function generateMetadata(props: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);
  return { title: product?.name ?? "Product not found" };
}

export default async function ProductPage(props: PageProps<"/products/[slug]">) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  // Share link only for an approved affiliate (same rule as /affiliate/*). The code still comes from
  // the legacy Affiliate record until affiliate approval is built (US-20/21).
  const { user, decision } = await checkAffiliate();
  const affiliate = decision === "allow" && user ? await getAffiliateByUserId(user.id) : undefined;
  const shareLink = affiliate
    ? `${await getOrigin()}/r/${affiliate.code}?to=${encodeURIComponent(`/products/${product.slug}`)}`
    : null;
  const earnPerSale = Math.floor((product.priceCentavos * product.commissionRateBps) / 10_000);

  return (
    <div className="grid gap-10 md:grid-cols-2">
      <ProductImage product={product} sizes="(min-width: 768px) 50vw, 100vw" priority className="rounded-2xl" />
      <div className="space-y-6">
        <div className="space-y-2">
          <Link
            href={`/products?category=${product.category.slug}`}
            className="text-sm text-muted-foreground hover:underline"
          >
            {product.category.name}
          </Link>
          <h1 className="text-3xl font-bold">{product.name}</h1>
          <p className="text-sm text-neutral-600">Sold by {product.merchant.storeName}</p>
          <p className="text-2xl font-semibold tabular-nums">{formatPeso(product.priceCentavos)}</p>
        </div>
        <p className="text-muted-foreground">{product.description}</p>
        <form action={addToCartAction} className="flex items-center gap-3">
          <input type="hidden" name="productId" value={product.id} />
          <NativeSelect name="qty" defaultValue="1" aria-label="Quantity" className="w-20">
            {Array.from({ length: Math.min(10, Math.max(product.stock, 1)) }, (_, i) => (
              <NativeSelectOption key={i + 1} value={i + 1}>
                {i + 1}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button size="lg" disabled={product.stock === 0}>
            <ShoppingCart />
            {product.stock === 0 ? "Out of stock" : "Add to cart"}
          </Button>
          <span className="text-sm text-muted-foreground">{product.stock} in stock</span>
        </form>

        <Card className="bg-brand/5 ring-brand/20">
          <CardContent className="space-y-3">
            <p>
              <span className="font-semibold">Affiliates earn {formatPercent(product.commissionRateBps)}</span> on this
              product — {formatPeso(earnPerSale)} per unit sold through their link.
            </p>
            {shareLink ? (
              <CopyField label="Your share link" value={shareLink} />
            ) : (
              <Button variant="link" className="px-0 text-brand" asChild>
                <Link href="/account/become-affiliate">Join the affiliate program →</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
