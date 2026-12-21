"use client";

import { useActionState, useState } from "react";
import { EyeOff, LoaderCircle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { setProductActiveByAdminAction, type AdminProductState } from "./actions";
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

type Props = { id: string; name: string; storeName: string; isActive: boolean; byAdmin: boolean };

/**
 * US-34: the admin deactivates any product, or activates one an admin deactivated, after a confirm.
 * A product only its merchant deactivated can still be deactivated by the admin, so the merchant
 * cannot show it again.
 */
export function ProductActiveButton({ id, name, storeName, isActive, byAdmin }: Props) {
  const [open, setOpen] = useState(false);
  const [, formAction, pending] = useActionState<AdminProductState, FormData>(async (prev, formData) => {
    const result = await setProductActiveByAdminAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    setOpen(false);
    return result;
  }, undefined);
  const label = byAdmin ? "Activate" : "Deactivate";

  return (
    <>
      <Button
        size="sm"
        variant={byAdmin ? "outline" : "ghost"}
        className={byAdmin ? undefined : "text-danger-800 hover:text-danger-800"}
        onClick={() => setOpen(true)}
        aria-label={`${label} ${name}`}
      >
        {byAdmin ? <RotateCcw aria-hidden /> : <EyeOff aria-hidden />}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{byAdmin ? "Activate this product?" : "Deactivate this product?"}</DialogTitle>
            <DialogDescription>
              <span className="font-medium text-foreground">{name}</span> from {storeName}.{" "}
              {byAdmin
                ? "It goes back to how its merchant had it (shown or hidden), and the merchant can manage it again."
                : isActive
                  ? "It is hidden from the store and can no longer be bought. The merchant cannot activate it again; only an admin can."
                  : "Its merchant already hid it. This keeps it hidden: the merchant cannot activate it again; only an admin can."}
            </DialogDescription>
          </DialogHeader>
          <form action={formAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="active" value={String(byAdmin)} />
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={pending}>
                  Cancel
                </Button>
              </DialogClose>
              <Button disabled={pending} className={byAdmin ? undefined : DANGER}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                {label}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
