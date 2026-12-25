"use client";

import { useActionState, useEffect, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, TriangleAlert, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { checkRefundAction, refundOrderAction, type CheckRefundState, type RefundState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
};

/**
 * The reference form, shown once the check says the order can be refunded. Also used to record the
 * refund of a flagged order (US-41) with its own action and button label.
 */
export function RefundForm({
  orderNumber,
  hidden,
  onDone,
  action = refundOrderAction,
  submitLabel = "Refund order",
}: {
  orderNumber?: string;
  /** Hidden fields sent with the reference; defaults to the order number. */
  hidden?: Record<string, string>;
  onDone: () => void;
  action?: (prev: RefundState, formData: FormData) => Promise<RefundState>;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState<RefundState, FormData>(async (prev, formData) => {
    const result = await action(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.warning) toast.warning(result.warning);
    if (result?.error) toast.error(result.error);
    // A reference error (bad format, or already used) stays in the dialog to be fixed.
    if (!result?.referenceError) onDone();
    return result;
  }, undefined);

  return (
    <form action={formAction} noValidate key={state?.reference ?? ""} className="space-y-4">
      {Object.entries(hidden ?? { orderNumber: orderNumber ?? "" }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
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
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={pending}>
            Cancel
          </Button>
        </DialogClose>
        <Button className={DANGER} disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Runs the read-only server check when the dialog opens (US-43 security review M1, like the payout
 * check): the admin sends money only once it says ready. If not, only the reason and Close show.
 */
function CheckThenRefund({ orderNumber, total, paidOut, onDone }: Props & { onDone: () => void }) {
  const [check, setCheck] = useState<CheckRefundState | null>(null);
  useEffect(() => {
    let live = true;
    checkRefundAction(orderNumber)
      .then((result) => live && setCheck(result))
      .catch(() => live && setCheck({ ready: false, error: "Could not check this order. Please try again." }));
    return () => {
      live = false;
    };
  }, [orderNumber]);

  if (check === null) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-neutral-600">
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Checking the order…
      </p>
    );
  }
  if (!check.ready) {
    return (
      <div className="space-y-4">
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-800">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {check.error}
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p role="status" className="flex items-start gap-2 rounded-xl bg-success-50 px-4 py-3 text-sm text-success-800">
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        {`Ready to refund: send ${total} to the customer in GCash.${check.windowEnds ? ` The return window ends ${check.windowEnds}; after that the order cannot be refunded.` : ""}`}
      </p>
      {paidOut && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-50 p-4 text-sm text-warning-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {paidOut} was already paid out to merchants or affiliates. It stays paid and is not reversed.
        </p>
      )}
      <RefundForm orderNumber={orderNumber} onDone={onDone} />
    </div>
  );
}

/**
 * US-32: the admin refunds a full paid order. US-43: the dialog checks the order first; the admin
 * then returns the money in GCash and enters the reference, saved with their name. When the order is
 * not `refundable` only the button is hidden: the check renews the session cookie, which refreshes the
 * page, and a dialog already open must keep showing the reason.
 */
export function RefundOrderButton({ orderNumber, total, paidOut, refundable }: Props & { refundable: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {refundable && (
        <Button size="sm" className={DANGER} onClick={() => setOpen(true)}>
          <Undo2 aria-hidden />
          Refund order
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refund order {orderNumber}?</DialogTitle>
            <DialogDescription>
              {`The whole order (${total}) is refunded. Unpaid merchant earnings and commissions are reversed, and stock is not put back. Send the money in GCash only after the check below says it is ready, then enter the reference number from the receipt. This cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so the check runs again and the form starts fresh each time. */}
          {open && (
            <CheckThenRefund orderNumber={orderNumber} total={total} paidOut={paidOut} onDone={() => setOpen(false)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
