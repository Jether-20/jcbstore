import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getProductBySlug } from "@/lib/products";
import { formatPeso } from "@/server/domain/money";
import { maxQuantity } from "@/server/domain/cart-quantity";
import { productsHref, storeHref } from "@/server/domain/product-list";
import { StatusBadge } from "@/components/StatusBadge";
import { ProductGallery } from "./ProductGallery";
import { AddToCartForm } from "./AddToCartForm";
import { AffiliateBox } from "./AffiliateBox";

export async function generateMetadata(props: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);
  return { title: product?.name ?? "Product not found" };
}

/** Product detail (US-12, FR-CAT-02, FR-CAT-07, docs/05 8.3). Hidden or unknown products are 404. */
export default async function ProductPage(props: PageProps<"/products/[slug]">) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();
  const soldOut = product.stock === 0;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-neutral-600">
          <li>
            <Link href="/" className="hover:underline">
              Home
            </Link>
          </li>
          <li className="flex items-center gap-1">
            <ChevronRight className="size-4" aria-hidden />
            <Link href={productsHref({ category: product.category.slug })} className="hover:underline">
              {product.category.name}
            </Link>
          </li>
          <li aria-current="page" className="flex items-center gap-1 font-medium text-neutral-900">
            <ChevronRight className="size-4 text-neutral-600" aria-hidden />
            {product.name}
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 md:grid-cols-2 lg:gap-12">
        <ProductGallery name={product.name} images={product.imageUrls} soldOut={soldOut} />

        <div className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-4xl font-semibold break-words text-neutral-900">{product.name}</h1>
            <p className="text-neutral-600">
              by{" "}
              <Link href={storeHref(product.merchant.slug)} className="font-medium text-primary-700 hover:underline">
                {product.merchant.storeName}
              </Link>
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-2xl font-semibold text-neutral-900 tabular-nums">{formatPeso(product.priceCentavos)}</p>
            {soldOut ? (
              <StatusBadge status="NEUTRAL" label="Out of stock" />
            ) : (
              <p className="text-sm text-neutral-600">In stock ({product.stock})</p>
            )}
          </div>

          <div className="max-w-sm">
            <AddToCartForm productId={product.id} max={maxQuantity(product.stock)} />
          </div>

          <p className="max-w-prose whitespace-pre-line text-neutral-700">{product.description}</p>

          <AffiliateBox
            slug={product.slug}
            merchantId={product.merchantId}
            priceCentavos={product.priceCentavos}
            commissionRateBps={product.commissionRateBps}
          />
        </div>
      </div>
    </div>
  );
}
