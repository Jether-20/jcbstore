"use client";

import { useTransition } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { removeFromCart, updateCartQuantity, type UpdateCartResult } from "@/lib/actions";
import { Button } from "@/components/ui/button";

/**
 * docs/05 8.4: [ - 1 + ] and Remove for one cart item. The server lowers the quantity to the stock
 * and 10 and recalculates the totals; the page re-renders with the new cart.
 */
export function CartItemControls({
  productId,
  name,
  qty,
  max,
}: {
  productId: string;
  name: string;
  /** Units counted now; 0 when out of stock (then only Remove is shown). */
  qty: number;
  /** Most units that can be bought: the stock, at most 10. */
  max: number;
}) {
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<UpdateCartResult>) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.message);
      else if (result.capped)
        toast.error(`Only ${result.quantity} can be bought. Your cart now has ${result.quantity}.`);
    });
  }

  return (
    <div className="flex items-center gap-2">
      {max > 0 && (
        <div
          role="group"
          aria-label={`Quantity of ${name}`}
          className="flex items-center rounded-md border bg-white shadow-xs"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => run(() => updateCartQuantity(productId, qty - 1))}
            disabled={pending || qty <= 1}
            aria-label={`Decrease quantity of ${name}`}
          >
            <Minus />
          </Button>
          <output className="w-8 text-center text-sm tabular-nums" aria-live="polite">
            {pending ? <Loader2 className="mx-auto size-4 animate-spin" aria-label="Updating" /> : qty}
          </output>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => run(() => updateCartQuantity(productId, qty + 1))}
            disabled={pending || qty >= max}
            aria-label={`Increase quantity of ${name}`}
          >
            <Plus />
          </Button>
        </div>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => run(() => removeFromCart(productId))}
        disabled={pending}
        aria-label={`Remove ${name}`}
      >
        Remove
      </Button>
    </div>
  );
}
