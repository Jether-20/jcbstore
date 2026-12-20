"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { BadgeCheck, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { checkPayoutAction, markPaidAction, type CheckPayoutState, type MarkPaidState } from "./actions";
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

type Props = { payoutId: string; payee: string; amount: string; gcashNumber: string };

function MarkPaidForm({ payoutId, onDone }: { payoutId: string; onDone: () => void }) {
  // Toasts are shown as soon as the action returns: a paid row leaves the open list, which unmounts
  // this form. A form error (already paid, items changed) also closes the dialog, since the page
  // then shows the current state. Only a reference error stays in the dialog to be fixed.
  const [state, formAction, pending] = useActionState<MarkPaidState, FormData>(async (prev, formData) => {
    const result = await markPaidAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    return result;
  }, undefined);

  useEffect(() => {
    if (state?.ok || state?.error) onDone();
  }, [state, onDone]);

  return (
    <form action={formAction} noValidate key={state?.reference ?? ""} className="space-y-4">
      <input type="hidden" name="payoutId" value={payoutId} />
      <div className="space-y-2">
        <Label htmlFor="reference">GCash reference number</Label>
        <Input
          id="reference"
          name="reference"
          required
          autoComplete="off"
          inputMode="text"
          defaultValue={state?.reference}
          aria-invalid={state?.referenceError ? true : undefined}
          aria-describedby={state?.referenceError ? "reference-error" : "reference-help"}
        />
        {state?.referenceError ? (
          <p id="reference-error" className="text-sm text-danger-800">
            {state.referenceError}
          </p>
        ) : (
          <p id="reference-help" className="text-sm text-muted-foreground">
            From the GCash receipt of the transfer. The payee sees it.
          </p>
        )}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          Mark as paid
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Runs the read-only server check when the dialog opens (US-31 security review): the admin sends
 * money only once it says ready. If it is not ready, only the reason and Close are shown.
 */
function CheckThenPay({
  payoutId,
  gcashNumber,
  onDone,
}: {
  payoutId: string;
  gcashNumber: string;
  onDone: () => void;
}) {
  const [check, setCheck] = useState<CheckPayoutState | null>(null);
  useEffect(() => {
    let live = true;
    checkPayoutAction(payoutId)
      .then((result) => live && setCheck(result))
      .catch(() => live && setCheck({ ready: false, error: "Could not check this payout. Please try again." }));
    return () => {
      live = false;
    };
  }, [payoutId]);

  if (check === null) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-neutral-600">
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Checking the payout…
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
        Ready to pay: send {check.amount} to GCash {gcashNumber}.
      </p>
      <MarkPaidForm payoutId={payoutId} onDone={onDone} />
    </div>
  );
}

/** US-31: check the payout, send the money in GCash, then record it here with the reference. */
export function MarkPaidButton({ payoutId, payee, amount, gcashNumber }: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} aria-label={`Mark payout of ${amount} to ${payee} as paid`}>
        <BadgeCheck aria-hidden />
        Mark as paid
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark {amount} as paid?</DialogTitle>
            <DialogDescription>
              Pay <span className="font-medium text-foreground">{payee}</span>. Send the money in GCash only after the
              check below says it is ready, then enter the reference number from the receipt. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so the check runs again and the form starts fresh each time. */}
          {open && <CheckThenPay payoutId={payoutId} gcashNumber={gcashNumber} onDone={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
