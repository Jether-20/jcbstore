"use client";

import { useActionState, useEffect } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { updateRatesAction, type RatesState, type RatesValues } from "./actions";
import type { RateField } from "@/lib/validation/settings";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const FIELDS: { name: RateField; label: string; help: string }[] = [
  { name: "platformFee", label: "Platform fee (%)", help: "Taken from each item's price. 0% to 50%." },
  {
    name: "defaultCommission",
    label: "Default commission (%)",
    help: "Suggested for new products. Between the minimum and maximum.",
  },
  { name: "minCommission", label: "Minimum commission (%)", help: "Lowest rate a merchant can set. From 0%." },
  {
    name: "maxCommission",
    label: "Maximum commission (%)",
    help: "Highest rate a merchant can set. Up to 50%, and the platform fee plus this at most 100%.",
  },
];

/** US-33: the admin edits the platform fee and commission rates. */
export function RatesForm({ saved, updatedAt }: { saved: RatesValues; updatedAt: string }) {
  const [state, formAction, pending] = useActionState<RatesState, FormData>(updateRatesAction, undefined);

  useEffect(() => {
    if (state?.savedAt) toast.success("Settings saved. New rates apply to orders paid from now on.");
  }, [state?.savedAt]);

  // After an error, show what was typed; otherwise the saved values from the server.
  const values = state?.values ?? saved;
  const formKey = `${JSON.stringify(values)}-${updatedAt}-${state?.savedAt ?? ""}`;

  return (
    <form action={formAction} className="space-y-4" noValidate key={formKey}>
      {state?.formError && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="updatedAt" value={updatedAt} />
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map(({ name, label, help }) => {
          const error = state?.fieldErrors?.[name];
          const describedBy = error ? `${name}-error` : `${name}-help`;
          return (
            <div key={name} className="space-y-2">
              <Label htmlFor={name}>{label}</Label>
              <Input
                id={name}
                name={name}
                inputMode="decimal"
                defaultValue={values[name]}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                className="h-10 rounded-md tabular-nums"
              />
              {error ? (
                <p id={`${name}-error`} className="text-sm text-destructive">
                  {error}
                </p>
              ) : (
                <p id={`${name}-help`} className="text-sm text-muted-foreground">
                  {help}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <Button disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        Save settings
      </Button>
    </form>
  );
}
