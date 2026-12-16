import type { Metadata } from "next";
import Link from "next/link";
import { ShoppingCart, TriangleAlert } from "lucide-react";
import { getCart } from "@/lib/cart";
import { formatPeso } from "@/server/domain/money";
import { maxQuantity } from "@/server/domain/cart-quantity";
import { ProductImage } from "@/components/ProductCard";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { CartItemControls } from "./CartItemControls";

export const metadata: Metadata = { title: "Cart" };

/**
 * Cart (US-13, FR-CART-01–04, docs/05 8.4): items grouped by merchant with a subtotal each and a
 * grand total. Prices, stock and totals are read on the server on every visit.
 */
export default async function CartPage() {
  const { groups, totalCentavos, count, missing } = await getCart();
  const lowered = groups.some((g) => g.items.some((i) => i.lowered || i.product.stock === 0));

  if (groups.length === 0) {
    return (
      <div className="mx-auto max-w-md space-y-6">
        <h1 className="text-3xl font-semibold text-neutral-900">Your cart</h1>
        {missing > 0 && <Notice>Some items are no longer available and were left out.</Notice>}
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={ShoppingCart} message="Your cart is empty.">
            <Button asChild>
              <Link href="/products">Browse products</Link>
            </Button>
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold text-neutral-900">Your cart</h1>

      {(missing > 0 || lowered) && (
        <Notice>
          {missing > 0 && "Some items are no longer available and were left out. "}
          {lowered && "Some quantities were lowered to the stock left; out-of-stock items are not counted."}
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
        <div className="space-y-4">
          {groups.map((group) => (
            <section
              key={group.merchantId}
              aria-labelledby={`store-${group.merchantId}`}
              className="rounded-xl bg-white p-4 shadow-sm md:p-6"
            >
              <h2 id={`store-${group.merchantId}`} className="text-lg font-semibold text-neutral-900">
                {group.storeName}
              </h2>
              <ul className="divide-y divide-neutral-200">
                {group.items.map(({ product, qty, lineTotalCentavos }) => (
                  <li key={product.id} className="flex gap-3 py-4 md:gap-4">
                    <Link href={`/products/${product.slug}`} className="shrink-0">
                      <ProductImage product={product} sizes="80px" className="w-16 md:w-20" />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <Link
                          href={`/products/${product.slug}`}
                          className="line-clamp-2 font-medium text-neutral-900 hover:underline"
                        >
                          {product.name}
                        </Link>
                        <p className="text-sm text-neutral-600 tabular-nums">
                          {formatPeso(product.priceCentavos)}
                          {qty > 1 && <span> each</span>}
                        </p>
                        {product.stock === 0 && <StatusBadge status="NEUTRAL" label="Out of stock" />}
                      </div>
                      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-2">
                        <CartItemControls
                          productId={product.id}
                          name={product.name}
                          qty={qty}
                          max={maxQuantity(product.stock)}
                        />
                        <p className="font-semibold text-neutral-900 tabular-nums">{formatPeso(lineTotalCentavos)}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-neutral-200 pt-4 text-sm">
                <span className="text-neutral-600">Subtotal</span>
                <span className="font-semibold text-neutral-900 tabular-nums">
                  {formatPeso(group.subtotalCentavos)}
                </span>
              </div>
            </section>
          ))}
        </div>

        <aside
          aria-labelledby="summary-title"
          className="space-y-4 rounded-xl bg-white p-4 shadow-sm md:p-6 lg:sticky lg:top-36"
        >
          <h2 id="summary-title" className="text-lg font-semibold text-neutral-900">
            Order summary
          </h2>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-neutral-600">
                Subtotal ({count} {count === 1 ? "item" : "items"})
              </dt>
              <dd className="text-neutral-900 tabular-nums">{formatPeso(totalCentavos)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-neutral-600">Shipping</dt>
              <dd className="text-neutral-900">Free</dd>
            </div>
            <Separator />
            <div className="flex justify-between text-base font-semibold text-neutral-900">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatPeso(totalCentavos)}</dd>
            </div>
          </dl>
          {/* A guest goes to login first (proxy), then back to /checkout. */}
          <Button asChild size="lg" className="h-12 w-full text-base">
            <Link href="/checkout">Checkout</Link>
          </Button>
        </aside>
      </div>
    </div>
  );
}

/** A warning note (docs/05 2.4: warning 50 background, 800 text). */
function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-50 p-4 text-sm text-warning-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
