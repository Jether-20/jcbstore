"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { updateProfileAction, type ProfileState, type ProfileValues } from "./actions";
import { MARITAL_STATUSES, type ProfileField } from "@/lib/validation/profile";
import { ageOn, MAX_AGE, MIN_AGE, parseIsoDate, todayInManila } from "@/server/domain/age";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";

const NAME_FIELDS: { name: ProfileField; label: string; autoComplete: string; help?: string }[] = [
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "middleName", label: "Middle name", autoComplete: "additional-name", help: "Optional." },
  { name: "lastName", label: "Last name", autoComplete: "family-name", help: "Optional." },
];

/** Age shown next to the date of birth; nothing for an empty, invalid or out-of-range date. */
function ageLabel(birthDate: string): string {
  if (!parseIsoDate(birthDate)) return "—";
  const age = ageOn(birthDate, todayInManila());
  return age >= 0 && age <= MAX_AGE ? `${age} ${age === 1 ? "year" : "years"} old` : "—";
}

function Field({
  name,
  label,
  help,
  error,
  children,
}: {
  name: ProfileField;
  label: string;
  help?: string;
  error?: string;
  children: (aria: { "aria-invalid"?: true; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const helpId = `${name}-help`;
  const errorId = `${name}-error`;
  const describedBy = error ? errorId : help ? helpId : undefined;
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      {children({ "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {help && !error && (
        <p id={helpId} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProfileForm({ saved }: { saved: ProfileValues }) {
  const [state, formAction, pending] = useActionState<ProfileState, FormData>(updateProfileAction, undefined);
  const router = useRouter();

  useEffect(() => {
    if (!state?.savedAt) return;
    toast.success("Profile updated.");
    // The action's own re-render still saw the old session cookie cache. The browser now has the
    // refreshed cookie, so a refresh renders the header with the new name.
    router.refresh();
  }, [state?.savedAt, router]);

  // After an error, show what was typed; otherwise the saved values from the server.
  const values = state?.values ?? saved;
  // Remount the inputs when the shown values change (React resets uncontrolled forms after an action).
  const formKey = `${JSON.stringify(values)}-${state?.savedAt ?? ""}`;
  const [birthDate, setBirthDate] = useState(values.birthDate);
  const [shownKey, setShownKey] = useState(formKey);
  if (shownKey !== formKey) {
    setShownKey(formKey);
    setBirthDate(values.birthDate);
  }

  return (
    <form action={formAction} className="space-y-4" noValidate key={formKey}>
      {NAME_FIELDS.map((field) => (
        <Field key={field.name} {...field} error={state?.fieldErrors?.[field.name]}>
          {(aria) => (
            <Input
              id={field.name}
              name={field.name}
              autoComplete={field.autoComplete}
              required={field.name === "firstName"}
              defaultValue={values[field.name]}
              className="h-10 rounded-md"
              {...aria}
            />
          )}
        </Field>
      ))}

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
        <Field
          name="birthDate"
          label="Date of birth"
          help={`Optional. You must be at least ${MIN_AGE}.`}
          error={state?.fieldErrors?.birthDate}
        >
          {(aria) => (
            <Input
              id="birthDate"
              name="birthDate"
              type="date"
              autoComplete="bday"
              max={todayInManila()}
              defaultValue={values.birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="h-10 rounded-md"
              {...aria}
            />
          )}
        </Field>
        <div className="space-y-2">
          <p className="text-sm font-medium" id="age-label">
            Age
          </p>
          {/* Worked out from the date of birth as it is typed; never stored. */}
          <output htmlFor="birthDate" aria-labelledby="age-label" className="flex h-10 items-center tabular-nums">
            {ageLabel(birthDate)}
          </output>
        </div>
      </div>

      <Field name="maritalStatus" label="Marital status" help="Optional." error={state?.fieldErrors?.maritalStatus}>
        {(aria) => (
          <NativeSelect
            id="maritalStatus"
            name="maritalStatus"
            defaultValue={values.maritalStatus}
            className="w-full [&>select]:h-10 [&>select]:rounded-md [&>select]:text-base"
            {...aria}
          >
            <NativeSelectOption value="">Not set</NativeSelectOption>
            {MARITAL_STATUSES.map((s) => (
              <NativeSelectOption key={s.value} value={s.value}>
                {s.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </Field>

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
