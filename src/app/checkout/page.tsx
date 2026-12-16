import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { prisma } from "@/lib/db";
import { getCart } from "@/lib/cart";
import { requireUser } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { CHECKOUT_PROBLEM_MESSAGE, checkoutProblem } from "@/server/domain/checkout";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { CheckoutForm } from "./CheckoutForm";

export const metadata: Metadata = { title: "Checkout" };

/**
 * Checkout (US-14, FR-ORD-01–03, docs/05 8.5). Logged-in users only: a guest goes to login and comes
 * back here, with the guest cart moved to the account (US-19). The summary is the server's cart.
 */
export default async function CheckoutPage() {
  const user = await requireUser("/checkout");
  const [cart, merchant] = await Promise.all([
    getCart(),
    prisma.merchantProfile.findUnique({ where: { userId: user.id }, select: { id: true } }),
  ]);
  const problem = checkoutProblem(cart, merchant?.id ?? null);
  if (problem === "empty") redirect("/cart");

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold text-neutral-900">Checkout</h1>

      {problem ? (
        <div className="max-w-xl space-y-4 rounded-xl bg-warning-50 p-4 text-sm text-warning-800 md:p-6">
          <p className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{CHECKOUT_PROBLEM_MESSAGE[problem]}</span>
          </p>
          <Button asChild variant="outline">
            <Link href="/cart">Back to cart</Link>
          </Button>
        </div>
      ) : (
        <CheckoutForm
          initial={{ shippingName: user.name, shippingAddress: "", shippingPhone: "" }}
          expectedTotal={cart.totalCentavos}
          summary={
            <>
              <h2 id="summary-title" className="text-lg font-semibold text-neutral-900">
                Summary
              </h2>
              <ul className="space-y-3 text-sm">
                {cart.groups.map((group) => (
                  <li key={group.merchantId} className="space-y-1">
                    <p className="font-medium text-neutral-900">{group.storeName}</p>
                    <ul className="space-y-1">
                      {group.items.map(({ product, qty, lineTotalCentavos }) => (
                        <li key={product.id} className="flex justify-between gap-3 text-neutral-600">
                          <span className="min-w-0 break-words">
                            {product.name} × {qty}
                          </span>
                          <span className="shrink-0 tabular-nums">{formatPeso(lineTotalCentavos)}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              <Separator />
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-neutral-600">
                    {cart.count} {cart.count === 1 ? "item" : "items"}
                  </dt>
                  <dd className="text-neutral-900 tabular-nums">{formatPeso(cart.totalCentavos)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-neutral-600">Shipping</dt>
                  <dd className="text-neutral-900">Free</dd>
                </div>
                <div className="flex justify-between text-base font-semibold text-neutral-900">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatPeso(cart.totalCentavos)}</dd>
                </div>
              </dl>
            </>
          }
        />
      )}
    </div>
  );
}
