"use client";

import { useActionState, useState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { applyAsMerchantAction, type ApplicationState, type ApplicationValues } from "./actions";
import { DESCRIPTION_MAX, DESCRIPTION_MIN, STORE_NAME_MAX, type MerchantField } from "@/lib/validation/merchant";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  name: MerchantField;
  label: string;
  help?: string;
  error?: string;
  children: (aria: { "aria-invalid"?: true; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const helpId = `${name}-help`;
  const errorId = `${name}-error`;
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      {children({
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : help ? helpId : undefined,
      })}
      {help && !error && (
        <p id={helpId} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger-800">
          {error}
        </p>
      )}
    </div>
  );
}

const EMPTY: ApplicationValues = {
  storeName: "",
  description: "",
  contactNumber: "",
  gcashNumber: "",
  gcashSameAsContact: false,
};

/** Merchant application (US-06). `initial` fills the form when applying again after a rejection. */
export function MerchantApplicationForm({
  initial = EMPTY,
  reapply = false,
}: {
  initial?: ApplicationValues;
  reapply?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ApplicationState, FormData>(applyAsMerchantAction, undefined);

  // After an error, show what was typed; otherwise the starting values.
  const values = state?.values ?? initial;
  // Remount the inputs when the shown values change (React resets uncontrolled forms after an action).
  const formKey = JSON.stringify(values);
  const [sameAsContact, setSameAsContact] = useState(values.gcashSameAsContact);
  const [shownKey, setShownKey] = useState(formKey);
  if (shownKey !== formKey) {
    setShownKey(formKey);
    setSameAsContact(values.gcashSameAsContact);
  }
  const errors = state?.fieldErrors ?? {};
  const inputClass = "h-10 rounded-md";

  return (
    <form action={formAction} noValidate key={formKey} className="space-y-5">
      <Field
        name="storeName"
        label="Store name"
        help={`Up to ${STORE_NAME_MAX} characters. Your store link is made from it.`}
        error={errors.storeName}
      >
        {(aria) => (
          <Input
            id="storeName"
            name="storeName"
            required
            autoComplete="organization"
            defaultValue={values.storeName}
            className={inputClass}
            {...aria}
          />
        )}
      </Field>

      <Field
        name="description"
        label="Store description"
        help={`What you sell, in ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX} characters.`}
        error={errors.description}
      >
        {(aria) => (
          <textarea
            id="description"
            name="description"
            required
            rows={4}
            defaultValue={values.description}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
            {...aria}
          />
        )}
      </Field>

      <Field
        name="contactNumber"
        label="Contact number"
        help="Mobile number, e.g. 0917 123 4567."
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

      <div className="flex items-center gap-2">
        <Checkbox
          id="gcashSameAsContact"
          name="gcashSameAsContact"
          checked={sameAsContact}
          onCheckedChange={(checked) => setSameAsContact(checked === true)}
        />
        <Label htmlFor="gcashSameAsContact" className="font-normal">
          My GCash number is the same as my contact number
        </Label>
      </div>

      {!sameAsContact && (
        <Field
          name="gcashNumber"
          label="GCash payout number"
          help="Where your earnings are sent. Only you and JCBSTORE admins can see it."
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
      )}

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
