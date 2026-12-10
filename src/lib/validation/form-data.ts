/**
 * Turn a form's FormData into a plain object for a strict Zod schema.
 * React adds its own `$ACTION_*` fields to server-action forms; those are dropped so that
 * `.strict()` rejects only fields the user (or an attacker) added.
 */
export function formFields(formData: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION")) continue;
    fields[key] = typeof value === "string" ? value : "";
  }
  return fields;
}
