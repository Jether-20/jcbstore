"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, PackageCheck, Truck } from "lucide-react";
import { toast } from "sonner";
import { advanceOrderAction, type AdvanceState } from "../actions";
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

/**
 * The one next step for a merchant order (US-27): "Mark as shipped" at once, "Mark as delivered"
 * after a confirm, because delivery starts the return window and cannot be undone.
 */
export function AdvanceButton({
  id,
  from,
  notBefore,
}: {
  id: string;
  from: "TO_SHIP" | "SHIPPED";
  /** Delivered: when it becomes possible (24 hours after shipping), as text; null when it is now. */
  notBefore?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [, formAction, pending] = useActionState<AdvanceState, FormData>(async (prev, formData) => {
    const result = await advanceOrderAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    setOpen(false);
    return result;
  }, undefined);

  const fields = (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="from" value={from} />
    </>
  );

  if (from === "TO_SHIP") {
    return (
      <form action={formAction}>
        {fields}
        <Button disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Truck aria-hidden />}
          Mark as shipped
        </Button>
      </form>
    );
  }

  if (notBefore) {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button disabled aria-describedby="deliver-hint">
          <PackageCheck aria-hidden />
          Mark as delivered
        </Button>
        <p id="deliver-hint" className="text-sm text-neutral-600">
          Available from {notBefore}
        </p>
      </div>
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PackageCheck aria-hidden />
        Mark as delivered
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark this order as delivered?</DialogTitle>
            <DialogDescription>
              Only do this once the customer has the items. The return window starts now, and the status cannot go back.
            </DialogDescription>
          </DialogHeader>
          <form action={formAction}>
            {fields}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button disabled={pending}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                Mark as delivered
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
