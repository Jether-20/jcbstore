"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { markDeliveredAction, type DeliveredState } from "../actions";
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

/** US-39: the admin marks a shipped merchant order delivered, after a confirm. */
export function MarkDeliveredButton({ id, storeName }: { id: string; storeName: string }) {
  const [open, setOpen] = useState(false);
  const [, formAction, pending] = useActionState<DeliveredState, FormData>(async (prev, formData) => {
    const result = await markDeliveredAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    setOpen(false);
    return result;
  }, undefined);

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <PackageCheck aria-hidden />
        Mark as delivered
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark {storeName}&apos;s items as delivered?</DialogTitle>
            <DialogDescription>
              Do this only when you know the customer has the items. The return window starts now, and the status cannot
              go back.
            </DialogDescription>
          </DialogHeader>
          <form action={formAction}>
            <input type="hidden" name="id" value={id} />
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
