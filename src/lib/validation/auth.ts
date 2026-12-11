import { z } from "zod";
import { nextPathField } from "./redirect";

export const PASSWORD_MIN = 8; // FR-AUTH-07
export const PASSWORD_MAX = 128;
export const EMAIL_MAX = 254; // longest valid email address (RFC 5321)

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(EMAIL_MAX, "Email is too long.")
  .pipe(z.email("Enter a valid email address."));

/**
 * Register form (US-01). Email is trimmed and lower-cased; the password is kept exactly as typed.
 * `.strict()` rejects any field not listed here (docs/04-system-design.md section 5).
 */
export const registerSchema = z
  .object({
    email: emailField,
    password: z
      .string()
      .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters.`)
      .max(PASSWORD_MAX, `Password must be at most ${PASSWORD_MAX} characters.`)
      .refine((value) => value.trim().length > 0, "Password cannot be only spaces."),
    confirmPassword: z.string(),
    next: nextPathField,
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

/** Login form (US-02). Only shape is checked here; a wrong email or password gets one generic error. */
export const loginSchema = z
  .object({
    email: emailField,
    password: z.string().min(1).max(PASSWORD_MAX),
    // Checkbox: sent as "on" only when checked. Unchecked = the session ends when the browser closes.
    rememberMe: z
      .literal("on")
      .optional()
      .transform((value) => value === "on"),
    next: nextPathField,
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type RegisterField = "email" | "password" | "confirmPassword";
