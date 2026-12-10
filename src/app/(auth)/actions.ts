"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { loginSchema, registerSchema, type RegisterField } from "@/lib/validation/auth";
import { formFields } from "@/lib/validation/form-data";
import { fullName, namesFromEmail } from "@/server/domain/names";

export type FormState = { error?: string } | undefined;

export type RegisterState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<RegisterField, string>>;
      /** Unexpected failure, shown above the button. */
      formError?: string;
      /** Typed email, so the form keeps it after an error. Passwords are never sent back. */
      email?: string;
    }
  | undefined;

// ---------------------------------------------------------------- register (US-01)

export async function registerAction(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const parsed = registerSchema.safeParse(formFields(formData));
  const typedEmail = String(formData.get("email") ?? "").trim();

  if (!parsed.success) {
    const fieldErrors: Partial<Record<RegisterField, string>> = {};
    let unknownField = false;
    for (const issue of parsed.error.issues) {
      if (issue.code === "unrecognized_keys") unknownField = true;
      else fieldErrors[issue.path[0] as RegisterField] ??= issue.message;
    }
    if (unknownField) return { formError: "Could not create your account. Please try again.", email: typedEmail };
    return { fieldErrors, email: typedEmail };
  }

  const { email, password, next } = parsed.data;
  try {
    // Names, role (CUSTOMER) and the final `name` are set on the server by the user.create hook in
    // src/lib/auth.ts; `name` is passed only because Better Auth requires it.
    // autoSignIn is on, so this also starts the session (nextCookies() sets the cookie).
    await auth.api.signUpEmail({
      body: { name: fullName(namesFromEmail(email)), email, password },
      headers: await headers(),
    });
  } catch (err) {
    // Accepted risk: this tells the visitor the email is registered. US-01 requires the message.
    if (err instanceof APIError && err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
      return { fieldErrors: { email: "An account with this email already exists." }, email: typedEmail };
    }
    if (err instanceof APIError) {
      // Server log only (no user data): the Better Auth error code, for debugging. Swap for the
      // project logger if one is added.
      console.error("registerAction: sign-up rejected", err.body?.code ?? err.message);
      return { formError: "Could not create your account. Please try again.", email: typedEmail };
    }
    throw err;
  }
  redirect(next);
}

// ---------------------------------------------------------------- login / logout (US-02)

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(formFields(formData));
  // One generic message for every failure, so it never reveals which part was wrong.
  if (!parsed.success) return { error: "Incorrect email or password." };

  const { email, password, next } = parsed.data;
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
  } catch (err) {
    if (!(err instanceof APIError)) throw err;
    return { error: "Incorrect email or password." };
  }
  redirect(next);
}

export async function logoutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
