"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, TriangleAlert, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { refundOrderAction, type RefundState } from "../actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const DANGER = "bg-danger-600 text-white hover:bg-danger-600/90";

type Props = {
  orderNumber: string;
  /** The order total, formatted. */
  total: string;
  /** Already paid out to merchants or affiliates, formatted; null when nothing is. */
  paidOut: string | null;
  /** A payout request holds money from this order (the server refuses the refund). */
  blocked: boolean;
  /** When the return window ends, formatted (US-44); null while nothing is delivered. */
  windowEnds: string | null;
};

/**
 * US-32: the admin refunds a full paid order, after a confirm that shows what stays paid. US-43: the
 * admin returns the money in GCash first and enters the reference, saved with their name.
 */
export function RefundOrderButton({ orderNumber, total, paidOut, blocked, windowEnds }: Props) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<RefundState, FormData>(async (prev, formData) => {
    const result = await refundOrderAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.warning) toast.warning(result.warning);
    if (result?.error) toast.error(result.error);
    // A reference error (bad format, or already used on another refund) stays in the dialog.
    if (!result?.referenceError) setOpen(false);
    return result;
  }, undefined);

  return (
    <>
      <Button size="sm" className={DANGER} onClick={() => setOpen(true)}>
        <Undo2 aria-hidden />
        Refund order
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refund order {orderNumber}?</DialogTitle>
            <DialogDescription>
              {blocked
                ? "A merchant or affiliate has a payout request with money from this order. Pay or cancel that request first."
                : `The whole order (${total}) is refunded. Unpaid merchant earnings and commissions are reversed, and stock is not put back. First return ${total} to the customer in GCash, then enter the reference number from the receipt. This cannot be undone.${windowEnds ? ` The return window ends ${windowEnds}; after that the order cannot be refunded.` : ""}`}
            </DialogDescription>
          </DialogHeader>
          {paidOut && !blocked && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-50 p-4 text-sm text-warning-800">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {paidOut} was already paid out to merchants or affiliates. It stays paid and is not reversed.
            </p>
          )}
          <form action={formAction} noValidate key={state?.reference ?? ""} className="space-y-4">
            <input type="hidden" name="orderNumber" value={orderNumber} />
            {!blocked && (
              <div className="space-y-2">
                <Label htmlFor="refund-reference">GCash reference number</Label>
                <Input
                  id="refund-reference"
                  name="reference"
                  required
                  autoComplete="off"
                  defaultValue={state?.reference}
                  aria-invalid={state?.referenceError ? true : undefined}
                  aria-describedby={state?.referenceError ? "refund-reference-error" : "refund-reference-help"}
                />
                {state?.referenceError ? (
                  <p id="refund-reference-error" className="text-sm text-danger-800">
                    {state.referenceError}
                  </p>
                ) : (
                  <p id="refund-reference-help" className="text-sm text-muted-foreground">
                    From the GCash receipt of the money returned to the customer. Saved with your name on the order.
                  </p>
                )}
              </div>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={pending}>
                  {blocked ? "Close" : "Cancel"}
                </Button>
              </DialogClose>
              {!blocked && (
                <Button className={DANGER} disabled={pending}>
                  {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                  Refund order
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
