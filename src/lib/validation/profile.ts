import { z } from "zod";
import { ageOn, MAX_AGE, MIN_AGE, parseIsoDate } from "@/server/domain/age";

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

/** Optional name: same rules as the first name, but empty becomes null. */
const optionalName = (label: string) =>
  z
    .string()
    .optional()
    .transform((value) => clean(value ?? ""))
    .pipe(
      z
        .string()
        .max(NAME_MAX, `${label} must be at most ${NAME_MAX} characters.`)
        .refine((value) => value === "" || isName(value), NAME_CHARS),
    )
    .transform((value) => value || null);

/** Civil status options (US-03a), in display order. Values match the Prisma enum MaritalStatus. */
export const MARITAL_STATUSES = [
  { value: "SINGLE", label: "Single" },
  { value: "MARRIED", label: "Married" },
  { value: "WIDOWED", label: "Widowed" },
  { value: "LEGALLY_SEPARATED", label: "Legally separated" },
  { value: "ANNULLED", label: "Annulled" },
  { value: "PREFER_NOT_TO_SAY", label: "Prefer not to say" },
] as const;
export type MaritalStatusValue = (typeof MARITAL_STATUSES)[number]["value"];
const MARITAL_VALUES = MARITAL_STATUSES.map((s) => s.value) as [MaritalStatusValue, ...MaritalStatusValue[]];

/**
 * Personal information form (US-03 names, US-03a personal info). Only the first name is required.
 * `today` is "YYYY-MM-DD" in Manila time and decides the age limits (18 to 120 years old).
 * `.strict()` rejects any other field, so the form can never change the email, role or id.
 */
export function profileSchema(today: string) {
  return z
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
      middleName: optionalName("Middle name"),
      lastName: optionalName("Last name"),
      birthDate: z
        .string()
        .optional()
        .transform((value) => (value ?? "").trim())
        .pipe(
          z
            .string()
            .refine((value) => value === "" || parseIsoDate(value) !== null, "Enter a valid date.")
            .refine(
              (value) => value === "" || parseIsoDate(value) === null || ageOn(value, today) >= MIN_AGE,
              `You must be at least ${MIN_AGE} years old.`,
            )
            .refine(
              (value) => value === "" || parseIsoDate(value) === null || ageOn(value, today) <= MAX_AGE,
              "Enter a valid date.",
            ),
        )
        .transform((value) => value || null),
      maritalStatus: z
        .enum(["", ...MARITAL_VALUES], "Choose an option from the list.")
        .optional()
        .transform((value) => value || null),
    })
    .strict();
}

export type ProfileInput = z.infer<ReturnType<typeof profileSchema>>;
export type ProfileField = "firstName" | "middleName" | "lastName" | "birthDate" | "maritalStatus";
