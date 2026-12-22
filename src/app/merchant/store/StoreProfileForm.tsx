"use client";

import { useActionState, useEffect } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { updateStoreProfileAction, type StoreProfileState, type StoreProfileValues } from "./actions";
import { DESCRIPTION_MAX, DESCRIPTION_MIN, type StoreProfileField } from "@/lib/validation/merchant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

function Field({
  name,
  label,
  help,
  error,
  children,
}: {
  name: StoreProfileField;
  label: string;
  help: string;
  error?: string;
  children: (aria: { "aria-invalid"?: true; "aria-describedby": string }) => React.ReactNode;
}) {
  const helpId = `${name}-help`;
  const errorId = `${name}-error`;
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      {children({ "aria-invalid": error ? true : undefined, "aria-describedby": error ? errorId : helpId })}
      {error ? (
        <p id={errorId} className="text-sm text-danger-800">
          {error}
        </p>
      ) : (
        <p id={helpId} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
    </div>
  );
}

/** Store profile form (US-38): description, contact number and GCash number. */
export function StoreProfileForm({ saved }: { saved: StoreProfileValues }) {
  const [state, formAction, pending] = useActionState<StoreProfileState, FormData>(updateStoreProfileAction, undefined);

  useEffect(() => {
    if (state?.savedAt) toast.success("Store profile updated.");
  }, [state?.savedAt]);

  // After an error, show what was typed; otherwise the saved values from the server.
  const values = state?.values ?? saved;
  // Remount the inputs when the shown values change (React resets uncontrolled forms after an action).
  const formKey = `${JSON.stringify(values)}-${state?.savedAt ?? ""}`;
  const errors = state?.fieldErrors ?? {};
  const inputClass = "h-10 rounded-md";

  return (
    <form action={formAction} noValidate key={formKey} className="space-y-5">
      <Field
        name="description"
        label="Store description"
        help={`What you sell, in ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX} characters. Shown on your store page.`}
        error={errors.description}
      >
        {(aria) => (
          <textarea
            id="description"
            name="description"
            required
            rows={5}
            defaultValue={values.description}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
            {...aria}
          />
        )}
      </Field>

      <Field
        name="contactNumber"
        label="Contact number"
        help="Mobile number, e.g. 0917 123 4567. Only you and JCBSTORE admins can see it."
        error={errors.contactNumber}
      >
        {(aria) => (
          <Input
            id="contactNumber"
            name="contactNumber"
            type="tel"
            inputMode="tel"
            required
            autoComplete="tel"
            defaultValue={values.contactNumber}
            className={inputClass}
            {...aria}
          />
        )}
      </Field>

      <Field
        name="gcashNumber"
        label="GCash payout number"
        help="Where your earnings are sent. Only you and JCBSTORE admins can see it. An open payout request keeps the number it was sent with."
        error={errors.gcashNumber}
      >
        {(aria) => (
          <Input
            id="gcashNumber"
            name="gcashNumber"
            type="tel"
            inputMode="tel"
            required
            defaultValue={values.gcashNumber}
            className={inputClass}
            {...aria}
          />
        )}
      </Field>

      {state?.formError && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      )}
      {/* Disabled while saving, so a double click saves once. */}
      <Button disabled={pending} className="h-10 rounded-md px-4">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
