import { z } from "zod";
import { slugify } from "@/server/domain/slug";

export const CATEGORY_NAME_MIN = 2;
export const CATEGORY_NAME_MAX = 40;

// Starts with a letter; then letters and accent marks, digits, spaces and & - ' ’ , .
// ("Tea & Non-Coffee", "Kids' Toys"). Anything else, including < and >, is rejected.
const NAME_PATTERN = /^\p{L}[\p{L}\p{M}\p{N} &'’,.-]*$/u;

/** Trim, collapse runs of spaces, and use one Unicode form so "é" is always stored the same way. */
const clean = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");

const categoryName = z
  .string()
  .transform(clean)
  .pipe(
    z
      .string()
      .min(1, "Enter a category name.")
      .min(CATEGORY_NAME_MIN, `Use at least ${CATEGORY_NAME_MIN} characters.`)
      .max(CATEGORY_NAME_MAX, `Use at most ${CATEGORY_NAME_MAX} characters.`)
      .regex(NAME_PATTERN, "Start with a letter. Use letters, numbers, spaces and & - ' , . only.")
      // The slug keeps only a-z and 0-9, so a name like "日本" would have an empty slug.
      .refine((value) => slugify(value) !== "", "Use at least one letter from A to Z or a number."),
  );

/**
 * Admin category forms (US-05). The slug is never sent by the form: the server makes it from
 * the name. `.strict()` rejects any other field.
 */
export const createCategorySchema = z.object({ name: categoryName }).strict();

export const renameCategorySchema = z
  .object({
    id: z.uuid("Could not find this category."),
    name: categoryName,
  })
  .strict();

export type CategoryField = "name";
