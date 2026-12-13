import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { CircleAlert, ShoppingCart, Trash2 } from "lucide-react";
import { getCartDetails } from "@/lib/cart";
import { getCurrentUser } from "@/server/auth/session";
import { AFFILIATE_RULES, getActiveAffiliateByCode } from "@/lib/affiliate";
import { formatPeso } from "@/server/domain/money";
import { checkoutAction, updateCartItemAction } from "@/lib/actions";
import { ProductImage } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage(props: PageProps<"/cart">) {
  const { error } = await props.searchParams;
  const [{ items, subtotal }, user, cookieStore] = await Promise.all([getCartDetails(), getCurrentUser(), cookies()]);
  const refCode = cookieStore.get(AFFILIATE_RULES.cookieName)?.value;
  const referrer = refCode ? await getActiveAffiliateByCode(refCode) : undefined;

  if (items.length === 0) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <CardContent className="space-y-4 py-6">
          <ShoppingCart className="mx-auto size-10 text-muted-foreground" />
          <h1 className="text-xl font-semibold">Your cart is empty</h1>
          <Button asChild>
            <Link href="/products">Browse products</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <h1 className="text-3xl font-bold">Cart</h1>
        {typeof error === "string" && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Card className="py-0">
          <ul className="divide-y">
            {items.map(({ product, qty, lineTotal }) => (
              <li key={product.id} className="flex flex-wrap items-center gap-4 p-4">
                <ProductImage product={product} sizes="80px" className="w-20 shrink-0 rounded-lg" />
                <div className="min-w-32 flex-1">
                  <Link href={`/products/${product.slug}`} className="font-medium hover:underline">
                    {product.name}
                  </Link>
                  <p className="text-sm text-muted-foreground">{formatPeso(product.priceCentavos)} each</p>
                </div>
                <form action={updateCartItemAction} className="flex items-center gap-2">
                  <input type="hidden" name="productId" value={product.id} />
                  <Input
                    type="number"
                    name="qty"
                    min={0}
                    max={10}
                    defaultValue={qty}
                    className="w-16"
                    aria-label={`Quantity of ${product.name}`}
                  />
                  <Button variant="outline">Update</Button>
                </form>
                <form action={updateCartItemAction}>
                  <input type="hidden" name="productId" value={product.id} />
                  <input type="hidden" name="qty" value={0} />
                  <Button variant="ghost" size="icon" aria-label={`Remove ${product.name}`}>
                    <Trash2 />
                  </Button>
                </form>
                <p className="w-24 text-right font-medium">{formatPeso(lineTotal)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatPeso(subtotal)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Shipping</span>
            <span>Free</span>
          </div>
          <Separator />
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>{formatPeso(subtotal)}</span>
          </div>
          {referrer && (
            <p className="rounded-lg bg-brand/10 px-3 py-2 text-xs">
              Referred by affiliate <span className="font-mono font-semibold">{referrer.code}</span>. You pay the same
              price — the affiliate earns from the store&apos;s margin.
            </p>
          )}
        </CardContent>
        <CardFooter className="border-t p-4">
          {user ? (
            <form action={checkoutAction} className="w-full">
              <Button variant="brand" size="lg" className="w-full">
                Place order (demo payment)
              </Button>
            </form>
          ) : (
            <Button size="lg" className="w-full" asChild>
              <Link href="/login?next=/cart">Log in to check out</Link>
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
