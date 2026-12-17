import { z } from "zod";
import { cleanText, phMobile, UNSAFE_TEXT } from "@/lib/validation/merchant";

export const PROMOTION_NOTE_MIN = 20;
export const PROMOTION_NOTE_MAX = 500;

/**
 * Affiliate application form (US-20). The server sets the user, status and code; `.strict()`
 * rejects any other field, so the form can never send them. The program rules must be accepted.
 */
export const affiliateApplicationSchema = z
  .object({
    promotionNote: z
      .string()
      .transform(cleanText)
      .pipe(
        z
          .string()
          .min(1, "Tell us how you will promote JCBSTORE.")
          .min(PROMOTION_NOTE_MIN, `Use at least ${PROMOTION_NOTE_MIN} characters.`)
          .max(PROMOTION_NOTE_MAX, `Use at most ${PROMOTION_NOTE_MAX} characters.`)
          .refine((value) => !UNSAFE_TEXT.test(value), "Do not use < or > in your note."),
      ),
    gcashNumber: phMobile("Enter your GCash number."),
    acceptRules: z.literal("on", "Accept the program rules to apply."),
  })
  .strict()
  .transform(({ promotionNote, gcashNumber }) => ({ promotionNote, gcashNumber }));

export type AffiliateApplication = z.infer<typeof affiliateApplicationSchema>;
export type AffiliateField = "promotionNote" | "gcashNumber" | "acceptRules";
