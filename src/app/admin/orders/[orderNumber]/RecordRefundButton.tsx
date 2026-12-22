"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, ReceiptText } from "lucide-react";
import { checkFlaggedRefundAction, recordFlaggedRefundAction, type CheckFlaggedState } from "../actions";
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
function CheckThenRecord({ orderNumber, onDone }: { orderNumber: string; onDone: () => void }) {
  const [check, setCheck] = useState<CheckFlaggedState | null>(null);
  useEffect(() => {
    let live = true;
    checkFlaggedRefundAction(orderNumber)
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
        Ready to refund: send {check.amount} to the customer in GCash.
      </p>
      <RefundForm
        orderNumber={orderNumber}
        onDone={onDone}
        action={recordFlaggedRefundAction}
        submitLabel="Record refund"
      />
    </div>
  );
}

/**
 * US-41 (FR-ORD-11): the payment of this order arrived but could not be applied. The admin returns
 * the amount received in GCash, then records it here with the reference; the order becomes REFUNDED.
 */
export function RecordRefundButton({ orderNumber, amount }: { orderNumber: string; amount: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <ReceiptText aria-hidden />
        Record refund
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record the refund of order {orderNumber}?</DialogTitle>
            <DialogDescription>
              {`Return ${amount} to the customer in GCash only after the check below says it is ready, then enter the reference number from the receipt. The order becomes refunded. This cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so the check runs again and the form starts fresh each time. */}
          {open && <CheckThenRecord orderNumber={orderNumber} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
