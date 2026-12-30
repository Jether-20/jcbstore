import Image from "next/image";
import Link from "next/link";
import { ImageOff, Plus } from "lucide-react";
import type { Product } from "@/lib/products";
import { formatPeso } from "@/server/domain/money";
import { addToCartAction } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * When an image loads (NFR-PERF-01): `first` before the others, `eager` at once, `lazy` near the screen.
 */
export type ImageLoad = "first" | "eager" | "lazy";

/**
 * For the cards of a product list: the first 2 fill the first row on a phone, the first 4 on a wide
 * screen; the rest wait until they are scrolled to.
 */
export const cardImageLoad = (index: number): ImageLoad => (index < 2 ? "first" : index < 4 ? "eager" : "lazy");

/** A product's cover image (the first of its images), square, through next/image (NFR-PERF-02). */
export function ProductImage({
  product,
  sizes,
  className,
  load = "lazy",
}: {
  product: Pick<Product, "name" | "imageUrls" | "stock">;
  sizes: string;
  className?: string;
  load?: ImageLoad;
}) {
  const src = product.imageUrls[0];
  return (
    <div className={cn("relative aspect-square overflow-hidden rounded-xl bg-neutral-100", className)}>
      {src ? (
        <Image
          src={src}
          alt={product.name}
          fill
          sizes={sizes}
          loading={load === "lazy" ? "lazy" : "eager"}
          fetchPriority={load === "first" ? "high" : "auto"}
          className={cn(
            "object-cover transition-transform duration-200 group-hover/card:scale-[1.03]",
            product.stock === 0 && "opacity-60",
          )}
        />
      ) : (
        <ImageOff className="absolute inset-0 m-auto size-8 text-neutral-600" aria-label="No image" />
      )}
    </div>
  );
}

/** Product card (docs/05): image, name, store, price, add to cart. */
export function ProductCard({ product, load }: { product: Product; load?: ImageLoad }) {
  const soldOut = product.stock === 0;
  return (
    <article className="group/card flex flex-col gap-3 rounded-xl bg-white p-3 shadow-sm transition-shadow hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="relative">
        <ProductImage product={product} sizes="(min-width: 1152px) 270px, (min-width: 768px) 33vw, 50vw" load={load} />
        {soldOut && (
          <span className="absolute top-2 left-2 rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700">
            Out of stock
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-1">
        <Link
          href={`/products/${product.slug}`}
          className="line-clamp-2 text-base font-medium text-neutral-900 hover:underline"
        >
          {product.name}
        </Link>
        <p className="text-sm text-neutral-600">{product.merchant.storeName}</p>
        <p className="text-lg font-semibold text-neutral-900 tabular-nums">{formatPeso(product.priceCentavos)}</p>
        <form action={addToCartAction} className="mt-auto pt-2">
          <input type="hidden" name="productId" value={product.id} />
          <Button variant="secondary" className="w-full" disabled={soldOut}>
            <Plus aria-hidden />
            {soldOut ? "Out of stock" : "Add to cart"}
          </Button>
        </form>
      </div>
    </article>
  );
}
