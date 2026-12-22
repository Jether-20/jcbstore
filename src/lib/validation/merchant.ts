import { z } from "zod";
import { normalizePhMobile } from "@/server/domain/phone";
import { slugify } from "@/server/domain/slug";

export const STORE_NAME_MIN = 2;
export const STORE_NAME_MAX = 60;
export const DESCRIPTION_MIN = 20;
export const DESCRIPTION_MAX = 500;

// Starts with a letter or digit ("7 Brew"); then letters and accent marks, digits, spaces and
// & - ' ’ , . ! ("Lola Nena's Kakanin"). Anything else, including < and >, is rejected.
const STORE_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’,.!-]*$/u;
// Free text may use any punctuation except < and >; control characters other than line breaks are refused.
export const UNSAFE_TEXT = /[<>\u0000-\u0009\u000B-\u001F\u007F]/u;

/** Trim, collapse runs of spaces, and use one Unicode form so "é" is always stored the same way. */
export const cleanLine = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");

/** Like cleanLine, but keeps line breaks (at most one empty line in a row). */
export const cleanText = (value: string) =>
  value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const MOBILE = "Enter a mobile number like 0917 123 4567.";
export const phMobile = (required: string) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1, required))
    .transform((value, ctx) => {
      const number = normalizePhMobile(value);
      if (!number) {
        ctx.addIssue({ code: "custom", message: MOBILE });
        return z.NEVER;
      }
      return number;
    });

export const storeNameSchema = z
  .string()
  .transform(cleanLine)
  .pipe(
    z
      .string()
      .min(1, "Enter your store name.")
      .min(STORE_NAME_MIN, `Use at least ${STORE_NAME_MIN} characters.`)
      .max(STORE_NAME_MAX, `Use at most ${STORE_NAME_MAX} characters.`)
      .regex(STORE_NAME_PATTERN, "Start with a letter or number. Use letters, numbers, spaces and & - ' , . ! only.")
      // The slug (for /store/[slug]) keeps only a-z and 0-9, so it must not end up empty.
      .refine((value) => slugify(value) !== "", "Use at least one letter from A to Z or a number."),
  );

export const storeDescriptionSchema = z
  .string()
  .transform(cleanText)
  .pipe(
    z
      .string()
      .min(1, "Describe your store.")
      .min(DESCRIPTION_MIN, `Use at least ${DESCRIPTION_MIN} characters.`)
      .max(DESCRIPTION_MAX, `Use at most ${DESCRIPTION_MAX} characters.`)
      .refine((value) => !UNSAFE_TEXT.test(value), "Do not use < or > in the description."),
  );

/**
 * Merchant application form (US-06). The server sets the user, status and slug; `.strict()`
 * rejects any other field, so the form can never send them. With "Same as contact number"
 * checked, the GCash number is the contact number.
 */
export const merchantApplicationSchema = z
  .object({
    storeName: storeNameSchema,
    description: storeDescriptionSchema,
    contactNumber: phMobile("Enter your contact number."),
    gcashSameAsContact: z.literal("on", "Could not read the form.").optional(),
    // Checked on its own so a wrong number shows with the other errors; "required" is checked below.
    gcashNumber: z
      .string()
      .optional()
      .transform((value, ctx) => {
        const trimmed = (value ?? "").trim();
        if (!trimmed) return null;
        const number = normalizePhMobile(trimmed);
        if (!number) {
          ctx.addIssue({ code: "custom", message: MOBILE });
          return z.NEVER;
        }
        return number;
      }),
  })
  .strict()
  .transform(({ storeName, description, contactNumber, gcashSameAsContact, gcashNumber }, ctx) => {
    const payout = gcashSameAsContact ? contactNumber : gcashNumber;
    if (!payout) {
      ctx.addIssue({ code: "custom", path: ["gcashNumber"], message: "Enter your GCash number." });
      return z.NEVER;
    }
    return { storeName, description, contactNumber, gcashNumber: payout };
  });

export type MerchantApplication = z.infer<typeof merchantApplicationSchema>;
export type MerchantField = "storeName" | "description" | "contactNumber" | "gcashNumber";

/**
 * Store profile form (US-38): the description, contact number and GCash number, with the same rules
 * as the application. `.strict()` rejects any other field, so the store name, slug and status can
 * never be changed here.
 */
export const storeProfileSchema = z
  .object({
    description: storeDescriptionSchema,
    contactNumber: phMobile("Enter your contact number."),
    gcashNumber: phMobile("Enter your GCash number."),
  })
  .strict();

export type StoreProfile = z.infer<typeof storeProfileSchema>;
export type StoreProfileField = keyof StoreProfile;
