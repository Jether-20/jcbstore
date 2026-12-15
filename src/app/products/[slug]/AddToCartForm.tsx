"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2, Minus, Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { addToCart, type AddToCartResult } from "@/lib/actions";
import { Button } from "@/components/ui/button";

/** docs/05 8.3: Qty [ - 1 + ] and Add to cart. The server checks the stock again. */
export function AddToCartForm({ productId, max }: { productId: string; max: number }) {
  const [qty, setQty] = useState(1);
  const [result, formAction, pending] = useActionState<AddToCartResult | null, FormData>(addToCart, null);

  useEffect(() => {
    if (!result) return;
    if (result.ok && result.capped) toast.success(`Added to cart. Limit reached: ${result.quantity} in your cart.`);
    else if (result.ok) toast.success(`Added to cart (${result.quantity} in your cart).`);
    else toast.error(result.message);
  }, [result]);

  if (max === 0) {
    return (
      <Button size="lg" className="w-full" disabled>
        Out of stock
      </Button>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="qty" value={qty} />
      <div className="flex items-center gap-3">
        <span id="qty-label" className="text-sm font-medium text-neutral-700">
          Qty
        </span>
        <div
          role="group"
          aria-labelledby="qty-label"
          className="flex items-center rounded-md border bg-white shadow-xs"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            disabled={qty <= 1}
            aria-label="Decrease quantity"
          >
            <Minus />
          </Button>
          <output className="w-10 text-center text-base tabular-nums" aria-live="polite">
            {qty}
          </output>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setQty((q) => Math.min(max, q + 1))}
            disabled={qty >= max}
            aria-label="Increase quantity"
          >
            <Plus />
          </Button>
        </div>
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ShoppingCart aria-hidden />}
        Add to cart
      </Button>
    </form>
  );
}
