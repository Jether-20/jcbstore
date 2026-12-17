"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, LoaderCircle, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { reviewMerchantAction } from "@/app/admin/merchants/actions";
import { reviewAffiliateAction } from "@/app/admin/affiliates/actions";
import type { ReviewState } from "@/lib/review-state";
import { REASON_MAX, REASON_MIN } from "@/lib/validation/merchant-review";
import { reviewActionsFor, type MerchantReviewAction, type ProfileStatus } from "@/server/domain/merchant";
import { cn } from "@/lib/utils";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type ReviewServerAction = (prev: ReviewState, formData: FormData) => Promise<ReviewState>;

export type ReviewCopy = Record<
  MerchantReviewAction,
  { label: string; title: string; description: string; danger: boolean; reason: boolean }
>;

/** Dialog text for merchant review (US-07). */
export const MERCHANT_COPY: ReviewCopy = {
  approve: {
    label: "Approve",
    title: "Approve this merchant?",
    description: "They can open the merchant dashboard and start selling right away.",
    danger: false,
    reason: false,
  },
  reject: {
    label: "Reject",
    title: "Reject this application?",
    description: "The applicant sees your reason and can fix their details and apply again.",
    danger: true,
    reason: true,
  },
  suspend: {
    label: "Suspend",
    title: "Suspend this merchant?",
    description: "They lose access to the merchant dashboard until an admin reactivates them.",
    danger: true,
    reason: true,
  },
  reactivate: {
    label: "Reactivate",
    title: "Reactivate this merchant?",
    description: "They can open the merchant dashboard again.",
    danger: false,
    reason: false,
  },
};

/** Dialog text for affiliate review (US-21). */
export const AFFILIATE_COPY: ReviewCopy = {
  approve: {
    label: "Approve",
    title: "Approve this affiliate?",
    description: "They get their referral code and can share links right away.",
    danger: false,
    reason: false,
  },
  reject: {
    label: "Reject",
    title: "Reject this application?",
    description: "The applicant sees your reason and can update their details and apply again.",
    danger: true,
    reason: true,
  },
  suspend: {
    label: "Suspend",
    title: "Suspend this affiliate?",
    description: "They lose access to the affiliate dashboard and their links stop earning until reactivated.",
    danger: true,
    reason: true,
  },
  reactivate: {
    label: "Reactivate",
    title: "Reactivate this affiliate?",
    description: "They can open the affiliate dashboard again and keep the same referral code.",
    danger: false,
    reason: false,
  },
};

/** What is reviewed: its server action, dialog text, detail page and who reads the reason. */
const KINDS = {
  merchant: { review: reviewMerchantAction, copy: MERCHANT_COPY, base: "/admin/merchants" },
  affiliate: { review: reviewAffiliateAction, copy: AFFILIATE_COPY, base: "/admin/affiliates" },
} satisfies Record<string, { review: ReviewServerAction; copy: ReviewCopy; base: string }>;

/** The profile being reviewed. `name` is the store name or the affiliate's name. */
type Props = { kind: keyof typeof KINDS; id: string; name: string; status: ProfileStatus; seen: string };
type Target = Props & (typeof KINDS)[keyof typeof KINDS] & { who: string; href: string };

const toTarget = (props: Props): Target => ({
  ...props,
  ...KINDS[props.kind],
  who: props.kind,
  href: `${KINDS[props.kind].base}/${props.id}`,
});

// docs/05 Buttons: Danger is danger 600 with white text, always behind a confirm dialog.
const DANGER = "bg-danger-600 text-white hover:bg-danger-600/90";

function ReviewForm({ target, action, onDone }: { target: Target; action: MerchantReviewAction; onDone: () => void }) {
  // Toasts are shown as soon as the action returns. Every action re-renders the page (the admin
  // check refreshes the session cookie), and a row that changed status leaves the list, which
  // unmounts this form before an effect could run. A form error (another admin decided, the
  // application changed) also goes to a toast and closes the dialog: the page now shows the
  // current state. Only a reason error stays in the dialog to be fixed.
  const [state, formAction, pending] = useActionState<ReviewState, FormData>(async (prev, formData) => {
    const result = await target.review(prev, formData);
    if (result?.savedAt) toast.success(result.message);
    if (result?.formError) toast.error(result.formError);
    return result;
  }, undefined);
  const copy = target.copy[action];

  useEffect(() => {
    if (state?.savedAt || state?.formError) onDone();
  }, [state, onDone]);

  return (
    <form action={formAction} noValidate key={state?.reason ?? ""} className="space-y-4">
      <input type="hidden" name="id" value={target.id} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="seen" value={target.seen} />
      {copy.reason && (
        <div className="space-y-2">
          <Label htmlFor="reason">Reason</Label>
          <textarea
            id="reason"
            name="reason"
            rows={4}
            required
            defaultValue={state?.reason}
            aria-invalid={state?.reasonError ? true : undefined}
            aria-describedby={state?.reasonError ? "reason-error" : "reason-help"}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
          />
          {state?.reasonError ? (
            <p id="reason-error" className="text-sm text-danger-800">
              {state.reasonError}
            </p>
          ) : (
            <p id="reason-help" className="text-sm text-muted-foreground">
              {REASON_MIN} to {REASON_MAX} characters. The {target.who} sees it.
            </p>
          )}
        </div>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button disabled={pending} className={cn(copy.danger && DANGER)}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {copy.label}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ReviewDialog({
  target,
  action,
  onOpenChange,
}: {
  target: Target;
  action: MerchantReviewAction | null;
  onOpenChange: (open: boolean) => void;
}) {
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  return (
    <Dialog open={action !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {action && (
          <>
            <DialogHeader>
              <DialogTitle>{target.copy[action].title}</DialogTitle>
              <DialogDescription>
                <span className="font-medium text-foreground">{target.name}</span>. {target.copy[action].description}
              </DialogDescription>
            </DialogHeader>
            {/* Mounted only while open, so it starts fresh each time. */}
            <ReviewForm target={target} action={action} onDone={close} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** List row: a ghost "⋯" menu with View details and the actions allowed for the status (docs/05 8.8). */
export function ReviewMenu(props: Props) {
  const target = toTarget(props);
  const [action, setAction] = useState<MerchantReviewAction | null>(null);
  const onOpenChange = useCallback((open: boolean) => !open && setAction(null), []);
  const actions = reviewActionsFor(target.status);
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
            <Link href={target.href}>
              <Eye aria-hidden />
              View details
            </Link>
          </DropdownMenuItem>
          {actions.length > 0 && <DropdownMenuSeparator />}
          {actions.map((a) => (
            <DropdownMenuItem
              key={a}
              onSelect={() => setAction(a)}
              className={cn(target.copy[a].danger && "text-danger-800 focus:text-danger-800")}
            >
              {target.copy[a].label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ReviewDialog target={target} action={action} onOpenChange={onOpenChange} />
    </>
  );
}

/** Detail page: the allowed actions as buttons. */
export function ReviewButtons(props: Props) {
  const target = toTarget(props);
  const [action, setAction] = useState<MerchantReviewAction | null>(null);
  const onOpenChange = useCallback((open: boolean) => !open && setAction(null), []);
  const actions = reviewActionsFor(target.status);
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((a) => (
        <Button
          key={a}
          className={cn("h-10 rounded-md px-4", target.copy[a].danger && DANGER)}
          onClick={() => setAction(a)}
        >
          {target.copy[a].label}
        </Button>
      ))}
      <ReviewDialog target={target} action={action} onOpenChange={onOpenChange} />
    </div>
  );
}
