"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { updateNameAction, type ProfileState } from "./actions";
import type { ProfileNameField } from "@/lib/validation/profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

const FIELDS: { name: ProfileNameField; label: string; autoComplete: string; help?: string }[] = [
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "lastName", label: "Last name", autoComplete: "family-name", help: "Optional." },
];

export function ProfileForm({ firstName, lastName }: { firstName: string; lastName: string }) {
  const [state, formAction, pending] = useActionState<ProfileState, FormData>(updateNameAction, undefined);

  const router = useRouter();

  useEffect(() => {
    if (!state?.savedAt) return;
    toast.success("Name updated.");
    // The action's own re-render still saw the old session cookie cache. The browser now has the
    // refreshed cookie, so a refresh renders the header with the new name.
    router.refresh();
  }, [state?.savedAt, router]);

  // After an error, show what was typed; otherwise the saved name from the server.
  const values = state?.values ?? { firstName, lastName };

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {FIELDS.map((field) => {
        const error = state?.fieldErrors?.[field.name];
        const helpId = `${field.name}-help`;
        const errorId = `${field.name}-error`;
        const describedBy = error ? errorId : field.help ? helpId : undefined;
        return (
          <div key={field.name} className="space-y-2">
            <Label htmlFor={field.name}>{field.label}</Label>
            <Input
              id={field.name}
              name={field.name}
              autoComplete={field.autoComplete}
              required={field.name === "firstName"}
              // React resets uncontrolled forms after an action; the key re-applies the values.
              defaultValue={values[field.name]}
              key={`${field.name}-${values[field.name]}-${state?.savedAt ?? ""}`}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              className="h-10 rounded-md"
            />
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
      <Button disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
