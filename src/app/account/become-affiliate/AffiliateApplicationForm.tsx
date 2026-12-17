"use client";

import { useActionState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { applyAsAffiliateAction, type AffiliateApplicationState, type AffiliateValues } from "./actions";
import { PROMOTION_NOTE_MAX, PROMOTION_NOTE_MIN, type AffiliateField } from "@/lib/validation/affiliate";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

function FieldMessage({ name, help, error }: { name: AffiliateField; help?: string; error?: string }) {
  if (error)
    return (
      <p id={`${name}-error`} className="text-sm text-danger-800">
        {error}
      </p>
    );
  return help ? (
    <p id={`${name}-help`} className="text-sm text-muted-foreground">
      {help}
    </p>
  ) : null;
}

const aria = (name: AffiliateField, error?: string, help = true) => ({
  "aria-invalid": error ? (true as const) : undefined,
  "aria-describedby": error ? `${name}-error` : help ? `${name}-help` : undefined,
});

const EMPTY: AffiliateValues = { promotionNote: "", gcashNumber: "", acceptRules: false };

/** Affiliate application (US-20). `initial` fills the form when applying again after a rejection. */
export function AffiliateApplicationForm({
  initial = EMPTY,
  reapply = false,
}: {
  initial?: AffiliateValues;
  reapply?: boolean;
}) {
  const [state, formAction, pending] = useActionState<AffiliateApplicationState, FormData>(
    applyAsAffiliateAction,
    undefined,
  );

  // After an error, show what was typed; otherwise the starting values.
  const values = state?.values ?? initial;
  const errors = state?.fieldErrors ?? {};

  return (
    // Remount the inputs when the shown values change (React resets uncontrolled forms after an action).
    <form action={formAction} noValidate key={JSON.stringify(values)} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="promotionNote">How will you promote JCBSTORE?</Label>
        <textarea
          id="promotionNote"
          name="promotionNote"
          required
          rows={4}
          defaultValue={values.promotionNote}
          placeholder="e.g. I will share products on my Facebook page and in my TikTok videos."
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
          {...aria("promotionNote", errors.promotionNote)}
        />
        <FieldMessage
          name="promotionNote"
          help={`Where and how you will share your links, in ${PROMOTION_NOTE_MIN} to ${PROMOTION_NOTE_MAX} characters.`}
          error={errors.promotionNote}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="gcashNumber">GCash payout number</Label>
        <Input
          id="gcashNumber"
          name="gcashNumber"
          type="tel"
          inputMode="tel"
          required
          autoComplete="tel"
          defaultValue={values.gcashNumber}
          className="h-10 rounded-md"
          {...aria("gcashNumber", errors.gcashNumber)}
        />
        <FieldMessage
          name="gcashNumber"
          help="Mobile number, e.g. 0917 123 4567. Only you and JCBSTORE admins can see it."
          error={errors.gcashNumber}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-start gap-2">
          <Checkbox
            id="acceptRules"
            name="acceptRules"
            defaultChecked={values.acceptRules}
            className="mt-0.5"
            {...aria("acceptRules", errors.acceptRules, false)}
          />
          <Label htmlFor="acceptRules" className="leading-snug font-normal">
            I accept the program rules: single tier only (no recruiting rewards), no commission on my own purchases, and
            commissions only on products sold through my links.
          </Label>
        </div>
        <FieldMessage name="acceptRules" error={errors.acceptRules} />
      </div>

      {state?.formError && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      )}
      {/* Disabled while sending, so a double click sends one application. */}
      <Button disabled={pending} className="h-10 rounded-md px-4">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? "Sending…" : reapply ? "Send application again" : "Send application"}
      </Button>
    </form>
  );
}
