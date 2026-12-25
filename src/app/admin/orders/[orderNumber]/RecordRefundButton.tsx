"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, ReceiptText } from "lucide-react";
import { checkUnappliedRefundAction, recordUnappliedRefundAction, type CheckUnappliedState } from "../actions";
import { RefundForm } from "./RefundOrderButton";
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

/** Runs the read-only check when the dialog opens: the admin sends money only once it says ready. */
function CheckThenRecord({ paymentId, onDone }: { paymentId: string; onDone: () => void }) {
  const [check, setCheck] = useState<CheckUnappliedState | null>(null);
  useEffect(() => {
    let live = true;
    checkUnappliedRefundAction(paymentId)
      .then((result) => live && setCheck(result))
      .catch(() => live && setCheck({ ready: false, error: "Could not check this payment. Please try again." }));
    return () => {
      live = false;
    };
  }, [paymentId]);

  if (check === null) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-neutral-600">
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Checking the payment…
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
        {check.simulated
          ? `Ready to record: this ${check.amount} payment was simulated. Do not send GCash; enter a test reference.`
          : `Ready to refund: send ${check.amount} to the customer in GCash.`}
      </p>
      <RefundForm
        hidden={{ paymentId }}
        onDone={onDone}
        action={recordUnappliedRefundAction}
        submitLabel="Record refund"
      />
    </div>
  );
}

/**
 * US-41 (FR-ORD-11): a payment for this order arrived but could not be applied. The admin returns
 * it in GCash, then records it here with the reference. A simulated payment has no money to send.
 */
export function RecordRefundButton({
  paymentId,
  amount,
  simulated,
  refundable,
}: {
  paymentId: string;
  amount: string;
  simulated: boolean;
  /** False once returned: hides the button only, so a dialog already open keeps showing the reason. */
  refundable: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {refundable && (
        <Button size="sm" onClick={() => setOpen(true)} aria-label={`Record refund of ${amount}`}>
          <ReceiptText aria-hidden />
          Record refund
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record the refund of {amount}?</DialogTitle>
            <DialogDescription>
              {simulated
                ? `This payment was simulated: no real money was received, so do not send GCash. Enter a test reference number. This cannot be undone.`
                : `Return ${amount} to the customer in GCash only after the check below says it is ready, then enter the reference number from the receipt. This cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so the check runs again and the form starts fresh each time. */}
          {open && <CheckThenRecord paymentId={paymentId} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
