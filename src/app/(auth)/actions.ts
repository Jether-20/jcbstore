"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { moveGuestCartToAccount } from "@/lib/cart";
import { loginSchema, registerSchema, type RegisterField } from "@/lib/validation/auth";
import { formFields } from "@/lib/validation/form-data";
import { fullName, namesFromEmail } from "@/server/domain/names";
import { REF_COOKIE } from "@/server/domain/referral";
import { minutesUntil } from "@/server/domain/login-throttle";
import {
  clientIp,
  finishLogin,
  releaseSignUp,
  reserveLogin,
  reserveSignUp,
  throttleKeys,
  type LoginGate,
} from "@/server/services/login-throttle";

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

/**
 * Moves the guest cart into the new session's account cart (US-19). A failure never blocks the login:
 * it is logged and the cookie stays, so the next login tries again.
 */
async function keepGuestCart(userId: string | undefined) {
  if (!userId) return;
  try {
    await moveGuestCartToAccount(userId);
  } catch (err) {
    console.error("moveGuestCartToAccount failed", err);
  }
}

/** "12 minutes", "1 minute": the wait shown when a limit is reached. */
function waitText(retryAt: Date): string {
  const minutes = minutesUntil(retryAt, new Date());
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

// ---------------------------------------------------------------- register (US-01)

const REGISTER_FAILED = "Could not create your account. Please try again.";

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
    if (unknownField) return { formError: REGISTER_FAILED, email: typedEmail };
    return { fieldErrors, email: typedEmail };
  }

  const { email, password, next } = parsed.data;
  const requestHeaders = await headers();

  // At most 5 new accounts per IP per hour (TS-09). Better Auth's own rate limit only covers its
  // HTTP routes, which this app does not expose.
  const ip = clientIp(requestHeaders);
  try {
    const gate = await reserveSignUp(ip);
    if (!gate.allowed) {
      return {
        formError: `Too many new accounts from your network. Please try again in ${waitText(gate.retryAt)}.`,
        email: typedEmail,
      };
    }
  } catch (err) {
    console.error("registerAction: throttle check failed", err);
    return { formError: REGISTER_FAILED, email: typedEmail };
  }

  let userId: string | undefined;
  try {
    // Names, role (CUSTOMER) and the final `name` are set on the server by the user.create hook in
    // src/lib/auth.ts; `name` is passed only because Better Auth requires it.
    // autoSignIn is on, so this also starts the session (nextCookies() sets the cookie).
    const result = await auth.api.signUpEmail({
      body: { name: fullName(namesFromEmail(email)), email, password },
      headers: requestHeaders,
    });
    userId = result?.user?.id;
  } catch (err) {
    await releaseSignUp(ip).catch((e) => console.error("registerAction: throttle update failed", e));
    // Accepted risk: this tells the visitor the email is registered. US-01 requires the message.
    if (err instanceof APIError && err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
      return { fieldErrors: { email: "An account with this email already exists." }, email: typedEmail };
    }
    if (err instanceof APIError) {
      // Server log only (no user data): the Better Auth error code, for debugging. Swap for the
      // project logger if one is added.
      console.error("registerAction: sign-up rejected", err.body?.code ?? err.message);
      return { formError: REGISTER_FAILED, email: typedEmail };
    }
    throw err;
  }
  await keepGuestCart(userId);
  redirect(next);
}

// ---------------------------------------------------------------- login / logout (US-02)

export type LoginState =
  | {
      error?: string;
      /** Typed email and checkbox, so the form keeps them after an error. The password is never sent back. */
      email?: string;
      rememberMe?: boolean;
    }
  | undefined;

// One message for a wrong email AND a wrong password, so it never reveals whether an account exists.
const BAD_CREDENTIALS = "Incorrect email or password.";
// Anything else (database down, unexpected bug): the user should retry, not doubt their password.
const LOGIN_FAILED = "Could not log you in. Please try again.";

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const kept = {
    email: String(formData.get("email") ?? "").trim(),
    rememberMe: formData.get("rememberMe") === "on",
  };
  const parsed = loginSchema.safeParse(formFields(formData));
  if (!parsed.success) return { error: BAD_CREDENTIALS, ...kept };

  const { email, password, rememberMe, next } = parsed.data;
  const requestHeaders = await headers();

  // Brute-force guard: 3 failed attempts per email (10 per IP) lock logins for 15 minutes.
  let gate: LoginGate;
  try {
    gate = await reserveLogin(throttleKeys(email, clientIp(requestHeaders)));
  } catch (err) {
    console.error("loginAction: throttle check failed", err);
    return { error: LOGIN_FAILED, ...kept };
  }
  if (!gate.allowed) {
    return { error: `Too many failed attempts. Please try again in ${waitText(gate.retryAt)}.`, ...kept };
  }

  let signInError: unknown = null;
  let userId: string | undefined;
  try {
    const result = await auth.api.signInEmail({ body: { email, password, rememberMe }, headers: requestHeaders });
    userId = result?.user?.id;
  } catch (err) {
    signInError = err;
  }

  // Bookkeeping only: if it fails, a logged-in user still gets in (the error is logged).
  await finishLogin(gate.keys, signInError === null).catch((err) =>
    console.error("loginAction: throttle update failed", err),
  );

  if (signInError === null) {
    await keepGuestCart(userId);
    redirect(next);
  }
  if (signInError instanceof APIError && signInError.body?.code === "INVALID_EMAIL_OR_PASSWORD") {
    return { error: BAD_CREDENTIALS, ...kept };
  }
  // Server log only (no email or password): what went wrong, for debugging.
  console.error(
    "loginAction: sign-in failed",
    signInError instanceof APIError ? (signInError.body?.code ?? signInError.message) : signInError,
  );
  return { error: LOGIN_FAILED, ...kept };
}

export async function logoutAction() {
  // Deletes the session in the database and clears the auth cookies (also the 5-minute cookie
  // cache). Safe to call with no session. Server actions reject cross-site posts (Origin check).
  await auth.api.signOut({ headers: await headers() });
  // On a shared browser the next person's orders must not be credited to this visit's referral.
  (await cookies()).delete(REF_COOKIE);
  redirect("/");
}
