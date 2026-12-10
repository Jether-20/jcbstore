/**
 * Suggest a first and last name from an email address (FR-AUTH-02).
 *
 * - The part before `@` is used; a `+tag` is dropped (`john.doe+shop@` → `john.doe`).
 * - It is split on `.`, `_` or `-`; empty pieces are ignored (`john..doe`, `.john`).
 * - The first piece is the first name; the rest, joined by spaces, is the last name.
 * - Each piece is capitalized: first letter upper case, the rest lower case.
 * - No separator → the whole part is the first name and the last name is null.
 *
 * Pure function: no database, fully unit-tested (tests/unit/names.test.ts).
 */
export type SuggestedName = { firstName: string; lastName: string | null };

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

export function namesFromEmail(email: string): SuggestedName {
  const local = email.trim().split("@")[0].split("+")[0];
  const parts = local
    .split(/[._-]+/)
    .filter(Boolean)
    .map(capitalize);

  // Nothing usable before "@" (e.g. "+tag@" or "...@"): fall back to the raw local part.
  if (parts.length === 0) return { firstName: capitalize(local || email.trim()), lastName: null };

  const [firstName, ...rest] = parts;
  return { firstName, lastName: rest.length > 0 ? rest.join(" ") : null };
}

/** Display name stored in Better Auth's `name` column: "First Last" or just "First". */
export function fullName({ firstName, lastName }: SuggestedName): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}
