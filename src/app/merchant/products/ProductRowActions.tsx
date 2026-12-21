"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EyeOff, LoaderCircle, MoreHorizontal, Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { setProductActiveAction, type ActiveState } from "./actions";
import { cn } from "@/lib/utils";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// docs/05 Buttons: Danger is danger 600 with white text, always behind a confirm dialog.
const DANGER = "bg-danger-600 text-white hover:bg-danger-600/90";

type Target = { id: string; name: string; active: boolean };
/** An admin deactivated the product (US-34): the merchant cannot activate it, so no menu item. */
type RowTarget = Target & { lockedByAdmin?: boolean };

function ActiveForm({ target, onDone }: { target: Target; onDone: () => void }) {
  // Toasts fire as soon as the action returns: every action re-renders the page (the merchant check
  // refreshes the session cookie), which can unmount this form before an effect runs.
  const [state, formAction, pending] = useActionState<ActiveState, FormData>(async (prev, formData) => {
    const result = await setProductActiveAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    return result;
  }, undefined);

  useEffect(() => {
    if (state) onDone();
  }, [state, onDone]);

  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={target.id} />
      <input type="hidden" name="active" value={String(!target.active)} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button disabled={pending} className={cn(target.active && DANGER)}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {target.active ? "Deactivate" : "Activate"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** List row: a ghost "⋯" menu with Edit and Deactivate or Activate (docs/05 Tables). */
export function ProductRowMenu({ lockedByAdmin = false, ...target }: RowTarget) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${target.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/merchant/products/${target.id}/edit`}>
              <Pencil aria-hidden />
              Edit
            </Link>
          </DropdownMenuItem>
          {!lockedByAdmin && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => setOpen(true)}
                className={cn(target.active && "text-danger-800 focus:text-danger-800")}
              >
                {target.active ? <EyeOff aria-hidden /> : <RotateCcw aria-hidden />}
                {target.active ? "Deactivate" : "Activate"}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{target.active ? "Deactivate this product?" : "Activate this product?"}</DialogTitle>
            <DialogDescription>
              <span className="font-medium text-foreground">{target.name}</span>.{" "}
              {target.active
                ? "It is hidden from the store and can no longer be bought. You can activate it again anytime."
                : "It shows in the store again and can be bought."}
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so it starts fresh each time. */}
          {open && <ActiveForm target={target} onDone={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** After a save redirects here with ?saved=…: one toast, then the flag is dropped from the URL. */
export function SavedToast({ kind }: { kind: "created" | "updated" }) {
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    toast.success(kind === "created" ? "Product added. It shows in the store now." : "Product saved.");
    const url = new URL(window.location.href);
    url.searchParams.delete("saved");
    window.history.replaceState(window.history.state, "", url);
  }, [kind]);
  return null;
}
