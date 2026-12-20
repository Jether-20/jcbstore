"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { BadgeCheck, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { markPaidAction, type MarkPaidState } from "./actions";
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

/** US-31: send the money in GCash first, then record it here with the reference, after a confirm. */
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
              Send {amount} to <span className="font-medium text-foreground">{payee}</span> at GCash {gcashNumber}{" "}
              first, then enter the reference number from the receipt. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so it starts fresh each time. */}
          {open && <MarkPaidForm payoutId={payoutId} onDone={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
