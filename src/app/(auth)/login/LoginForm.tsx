"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { loginAction, type LoginState } from "../actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, undefined);
  // React resets an uncontrolled form after an action; a new key re-applies the kept values.
  const keptKey = `${state?.email ?? ""}-${state?.rememberMe ?? false}-${state?.error ?? ""}`;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          key={`email-${keptKey}`}
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state?.email}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? "login-error" : undefined}
          className="h-10 rounded-md"
        />
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link href="/forgot-password" className="text-sm text-muted-foreground underline hover:text-foreground">
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="password"
          name="password"
          required
          autoComplete="current-password"
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? "login-error" : undefined}
          className="h-10 rounded-md"
        />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox key={`remember-${keptKey}`} id="rememberMe" name="rememberMe" defaultChecked={state?.rememberMe} />
        <Label htmlFor="rememberMe" className="font-normal">
          Remember me
        </Label>
      </div>
      {state?.error && (
        <Alert variant="destructive" id="login-error">
          <CircleAlert />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button className="w-full" disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? "Logging in…" : "Log in"}
      </Button>
    </form>
  );
}
