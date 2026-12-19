"use client";

import { useActionState, useState } from "react";
import { CheckCheck, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { approveAction, type ApproveState } from "./actions";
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

type Ids = { earningIds: string[]; commissionIds: string[] };

function useApprove(onDone?: () => void) {
  return useActionState<ApproveState, FormData>(async (prev, formData) => {
    const result = await approveAction(prev, formData);
    if (result?.message) toast.success(result.message);
    if (result?.error) toast.error(result.error);
    onDone?.();
    return result;
  }, undefined);
}

function IdFields({ earningIds, commissionIds }: Ids) {
  return (
    <>
      <input type="hidden" name="earningIds" value={earningIds.join(",")} />
      <input type="hidden" name="commissionIds" value={commissionIds.join(",")} />
    </>
  );
}

/** US-29: approves one earning or commission. */
export function ApproveOneButton({ kind, id, label }: { kind: "EARNING" | "COMMISSION"; id: string; label: string }) {
  const [, formAction, pending] = useApprove();
  return (
    <form action={formAction}>
      <IdFields earningIds={kind === "EARNING" ? [id] : []} commissionIds={kind === "COMMISSION" ? [id] : []} />
      <Button size="sm" variant="outline" disabled={pending} aria-label={label}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        Approve
      </Button>
    </form>
  );
}

/** US-29: approves every listed item except flagged fast deliveries at once, after a confirm. */
export function ApproveAllButton({
  earningIds,
  commissionIds,
  total,
  flagged,
}: Ids & { total: string; flagged: number }) {
  const [open, setOpen] = useState(false);
  const [, formAction, pending] = useApprove(() => setOpen(false));
  const count = earningIds.length + commissionIds.length;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <CheckCheck aria-hidden />
        Approve all
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Approve all {count} {count === 1 ? "item" : "items"}?
            </DialogTitle>
            <DialogDescription>
              {total} becomes available for payout requests. Approval cannot be undone.
              {flagged > 0 &&
                ` ${flagged} flagged fast ${flagged === 1 ? "delivery is" : "deliveries are"} left out: approve ${flagged === 1 ? "it" : "them"} one by one.`}
            </DialogDescription>
          </DialogHeader>
          <form action={formAction}>
            <IdFields earningIds={earningIds} commissionIds={commissionIds} />
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button disabled={pending}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                Approve all
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
