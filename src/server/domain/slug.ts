/**
 * URL slug from a name (US-05 categories): "Tea & Non-Coffee" → "tea-and-non-coffee".
 *
 * - Accents are removed ("Café" → "cafe"), "&" becomes "and", everything else that is not
 *   a-z or 0-9 becomes a single "-", and "-" is trimmed from both ends.
 * - At most SLUG_MAX characters, cut on a "-" when possible so no word is split.
 * - Returns "" when the name has no letters or digits that fit (e.g. "!!!" or "日本"):
 *   callers must treat that as invalid.
 *
 * Pure function: no database, fully unit-tested (tests/unit/slug.test.ts). The categories
 * migration SQL follows the same rules for plain ASCII names.
 */
export const SLUG_MAX = 60;

export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= SLUG_MAX) return slug;
  const cut = slug.slice(0, SLUG_MAX);
  const lastDash = cut.lastIndexOf("-");
  return (lastDash > 0 ? cut.slice(0, lastDash) : cut).replace(/-+$/, "");
}
