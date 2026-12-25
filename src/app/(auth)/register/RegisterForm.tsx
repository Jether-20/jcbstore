"use client";

import { useActionState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { registerAction, type RegisterState } from "../actions";
import type { RegisterField } from "@/lib/validation/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, AlertDescription } from "@/components/ui/alert";

const FIELDS: { name: RegisterField; label: string; autoComplete: string; help?: string; toggleLabel?: string }[] = [
  { name: "email", label: "Email", autoComplete: "email" },
  {
    name: "password",
    label: "Password",
    autoComplete: "new-password",
    help: "At least 8 characters.",
  },
  {
    name: "confirmPassword",
    label: "Confirm password",
    autoComplete: "new-password",
    toggleLabel: "password confirmation",
  },
];

export function RegisterForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<RegisterState, FormData>(registerAction, undefined);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {FIELDS.map((field) => {
        const error = state?.fieldErrors?.[field.name];
        const helpId = `${field.name}-help`;
        const errorId = `${field.name}-error`;
        const describedBy = error ? errorId : field.help ? helpId : undefined;
        const inputProps = {
          id: field.name,
          name: field.name,
          autoComplete: field.autoComplete,
          required: true,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy,
          className: "h-10 rounded-md",
        };
        return (
          <div key={field.name} className="space-y-2">
            <Label htmlFor={field.name}>{field.label}</Label>
            {field.name === "email" ? (
              // Keep the typed email after an error; React resets uncontrolled forms after an action.
              <Input key={`email-${state?.email ?? ""}`} type="email" defaultValue={state?.email} {...inputProps} />
            ) : (
              <PasswordInput toggleLabel={field.toggleLabel} {...inputProps} />
            )}
            {field.help && !error && (
              <p id={helpId} className="text-sm text-muted-foreground">
                {field.help}
              </p>
            )}
            {error && (
              <p id={errorId} className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        );
      })}
      {state?.formError && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      )}
      <Button className="w-full" disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
