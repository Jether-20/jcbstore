"use client";

import { useActionState, useEffect, useState } from "react";
import { Ban, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { cancelPayoutAction, type CancelPayoutState } from "./actions";
import { CANCEL_REASON_MAX, CANCEL_REASON_MIN } from "@/server/domain/payout";
import { Button } from "@/components/ui/button";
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

type Props = { payoutId: string; payee: string; amount: string };

function CancelForm({ payoutId, onDone }: { payoutId: string; onDone: () => void }) {
  // Like MarkPaidForm: toasts as soon as the action returns; only a reason error stays in the dialog.
  const [state, formAction, pending] = useActionState<CancelPayoutState, FormData>(async (prev, formData) => {
    const result = await cancelPayoutAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    return result;
  }, undefined);

  useEffect(() => {
    if (state?.ok || state?.error) onDone();
  }, [state, onDone]);

  return (
    <form action={formAction} noValidate key={state?.reason ?? ""} className="space-y-4">
      <input type="hidden" name="payoutId" value={payoutId} />
      <div className="space-y-2">
        <Label htmlFor="cancel-reason">Reason</Label>
        <textarea
          id="cancel-reason"
          name="reason"
          required
          rows={3}
          defaultValue={state?.reason}
          aria-invalid={state?.reasonError ? true : undefined}
          aria-describedby={state?.reasonError ? "cancel-reason-error" : "cancel-reason-help"}
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
        />
        {state?.reasonError ? (
          <p id="cancel-reason-error" className="text-sm text-danger-800">
            {state.reasonError}
          </p>
        ) : (
          <p id="cancel-reason-help" className="text-sm text-muted-foreground">
            {CANCEL_REASON_MIN} to {CANCEL_REASON_MAX} characters. The payee sees it on their Payouts page. Do not
            include phone or GCash numbers.
          </p>
        )}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={pending}>
            Keep request
          </Button>
        </DialogClose>
        <Button className={DANGER} disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          Cancel request
        </Button>
      </DialogFooter>
    </form>
  );
}

/** US-42: the admin cancels a payout request that cannot be paid, with a reason the payee sees. */
export function CancelPayoutButton({ payoutId, payee, amount }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label={`Cancel payout request of ${amount} from ${payee}`}
      >
        <Ban aria-hidden />
        Cancel
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel the {amount} payout request?</DialogTitle>
            <DialogDescription>
              From <span className="font-medium text-foreground">{payee}</span>. First make sure no admin has already
              sent this amount in GCash. Its approved items go back to their balance, and they can ask again. This
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so the form starts fresh each time. */}
          {open && <CancelForm payoutId={payoutId} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
