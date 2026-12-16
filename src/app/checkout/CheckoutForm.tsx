"use client";

import { useActionState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { placeOrderAction, type CheckoutState, type CheckoutValues } from "./actions";
import { ADDRESS_MAX, SHIPPING_NAME_MAX, type CheckoutField } from "@/lib/validation/checkout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Field({
  name,
  label,
  help,
  error,
  children,
}: {
  name: CheckoutField;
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
        <p id={helpId} className="text-sm text-neutral-600">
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

/**
 * docs/05 8.5: shipping details on the left, the summary and the button on the right. The summary is
 * rendered on the server and passed in. `expectedTotal` is the total shown, checked again by the server.
 */
export function CheckoutForm({
  initial,
  expectedTotal,
  summary,
}: {
  initial: CheckoutValues;
  expectedTotal: number;
  summary: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState<CheckoutState, FormData>(placeOrderAction, undefined);
  const values = state?.values ?? initial;
  const errors = state?.fieldErrors ?? {};
  const inputClass = "h-10 rounded-md";

  return (
    <form
      action={formAction}
      key={JSON.stringify(values)}
      className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8"
      noValidate
    >
      <section aria-labelledby="shipping-title" className="space-y-6 rounded-xl bg-white p-4 shadow-sm md:p-6">
        <h2 id="shipping-title" className="text-lg font-semibold text-neutral-900">
          Shipping details
        </h2>
        <Field name="shippingName" label="Full name" error={errors.shippingName}>
          {(aria) => (
            <Input
              id="shippingName"
              name="shippingName"
              autoComplete="name"
              required
              maxLength={SHIPPING_NAME_MAX}
              defaultValue={values.shippingName}
              className={inputClass}
              {...aria}
            />
          )}
        </Field>
        <Field
          name="shippingAddress"
          label="Address"
          help="House number, street, barangay, city and province."
          error={errors.shippingAddress}
        >
          {(aria) => (
            <textarea
              id="shippingAddress"
              name="shippingAddress"
              autoComplete="street-address"
              required
              rows={3}
              maxLength={ADDRESS_MAX}
              defaultValue={values.shippingAddress}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
              {...aria}
            />
          )}
        </Field>
        <Field
          name="shippingPhone"
          label="Mobile number"
          help="For the courier, e.g. 0917 123 4567."
          error={errors.shippingPhone}
        >
          {(aria) => (
            <Input
              id="shippingPhone"
              name="shippingPhone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              defaultValue={values.shippingPhone}
              className={inputClass}
              {...aria}
            />
          )}
        </Field>
      </section>

      <aside
        aria-labelledby="summary-title"
        className="space-y-4 rounded-xl bg-white p-4 shadow-sm md:p-6 lg:sticky lg:top-24"
      >
        {summary}
        <input type="hidden" name="expectedTotal" value={expectedTotal} />
        {state?.formError && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{state.formError}</AlertDescription>
          </Alert>
        )}
        <Button size="lg" className="h-12 w-full text-base" disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          Pay with GCash
        </Button>
        <p className="text-center text-xs text-neutral-600">Test payment only. No real money is charged.</p>
      </aside>
    </form>
  );
}
