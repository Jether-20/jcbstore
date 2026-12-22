import { z } from "zod";

/**
 * A GCash reference number as typed (US-31 payouts, US-43 refunds): spaces are dropped (GCash shows
 * it in groups, e.g. "1234 567 890123") and letters are uppercased, so a unique index also catches
 * case variants. 6 to 30 letters, digits or dashes.
 */
export const gcashReferenceSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, "").toUpperCase())
  .pipe(z.string().regex(/^[A-Za-z0-9-]{6,30}$/));

export const GCASH_REFERENCE_ERROR = "Enter the GCash reference number: 6 to 30 letters, digits or dashes.";
