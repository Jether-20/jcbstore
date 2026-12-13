import Link from "next/link";
import { Plus } from "lucide-react";
import type { Product } from "@/lib/products";
import { formatMoney } from "@/lib/format";
import { addToCartAction } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function ProductArt({ product, className }: { product: Product; className?: string }) {
  return (
    <div
      className={cn("flex aspect-square items-center justify-center rounded-lg", className)}
      style={{
        background: `linear-gradient(135deg, hsl(${product.hue} 70% 92%), hsl(${(product.hue + 40) % 360} 60% 80%))`,
      }}
      aria-hidden
    >
      <span className="text-6xl drop-shadow-sm">{product.emoji}</span>
    </div>
  );
}

export function ProductCard({ product }: { product: Product }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-1 flex-col gap-3">
        <Link href={`/products/${product.slug}`}>
          <ProductArt product={product} />
        </Link>
        <div className="flex flex-1 flex-col gap-1">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">{product.category.name}</p>
          <Link href={`/products/${product.slug}`} className="font-medium hover:underline">
            {product.name}
          </Link>
          <div className="mt-auto flex items-center justify-between pt-2">
            <span className="font-semibold">{formatMoney(product.priceCents)}</span>
            <form action={addToCartAction}>
              <input type="hidden" name="productId" value={product.id} />
              <Button variant="outline" size="sm" disabled={product.stock === 0}>
                {product.stock === 0 ? (
                  "Sold out"
                ) : (
                  <>
                    <Plus /> Add
                  </>
                )}
              </Button>
            </form>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
