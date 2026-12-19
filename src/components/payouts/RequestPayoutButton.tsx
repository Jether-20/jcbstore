"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import type { PayoutRequestState } from "@/server/payout-request";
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

type Props = {
  action: (prev: PayoutRequestState, formData: FormData) => Promise<PayoutRequestState>;
  expectedCentavos: number;
  amount: string;
  items: number;
  gcashNumber: string;
};

/** US-30: asks for a payout of the whole approved balance, after a confirm (docs/05 Feedback). */
export function RequestPayoutButton({ action, expectedCentavos, amount, items, gcashNumber }: Props) {
  const [open, setOpen] = useState(false);
  const [, formAction, pending] = useActionState<PayoutRequestState, FormData>(async (prev, formData) => {
    const result = await action(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    setOpen(false);
    return result;
  }, undefined);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Send aria-hidden />
        Request payout
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request a payout of {amount}?</DialogTitle>
            <DialogDescription>
              All {items} approved {items === 1 ? "item goes" : "items go"} into this request. An admin sends the money
              to GCash {gcashNumber}. You can have one request waiting at a time.
            </DialogDescription>
          </DialogHeader>
          <form action={formAction}>
            <input type="hidden" name="expectedCentavos" value={expectedCentavos} />
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button disabled={pending}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                Request payout
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
