import { z } from "zod";

export const NAME_MAX = 50;

// Starts with a letter; then Unicode letters and combining marks (José, Peñafrancia), spaces,
// apostrophes (' and ’), hyphens and periods (Ma. Clara). Anything else, including < > and digits,
// is rejected. So are names of only punctuation or accent marks.
const NAME_PATTERN = /^\p{L}[\p{L}\p{M}' ’.-]*$/u;
// Hangul fillers are letters (category Lo) but render as nothing, so a name could look blank.
const INVISIBLE_LETTERS = /[\u115F\u1160\u3164\uFFA0]/u;
const isName = (value: string) => NAME_PATTERN.test(value) && !INVISIBLE_LETTERS.test(value);
const NAME_CHARS = "Use letters, spaces, apostrophes, hyphens or periods only.";

/** Trim, collapse runs of spaces, and use one Unicode form so "é" is always stored the same way. */
const clean = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");

/**
 * Profile name form (US-03, FR-AUTH-03). First name is required; an empty last name becomes null.
 * `.strict()` rejects any other field, so the form can never change the email, role or id.
 */
export const profileNameSchema = z
  .object({
    firstName: z
      .string()
      .transform(clean)
      .pipe(
        z
          .string()
          .min(1, "Enter your first name.")
          .max(NAME_MAX, `First name must be at most ${NAME_MAX} characters.`)
          .refine(isName, NAME_CHARS),
      ),
    lastName: z
      .string()
      .optional()
      .transform((value) => clean(value ?? ""))
      .pipe(
        z
          .string()
          .max(NAME_MAX, `Last name must be at most ${NAME_MAX} characters.`)
          .refine((value) => value === "" || isName(value), NAME_CHARS),
      )
      .transform((value) => value || null),
  })
  .strict();

export type ProfileNameField = "firstName" | "lastName";
