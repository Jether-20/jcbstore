"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { profileNameSchema, type ProfileNameField } from "@/lib/validation/profile";
import { fullName } from "@/server/domain/names";
import { requireUser } from "@/server/auth/session";

export type ProfileState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<ProfileNameField, string>>;
      /** Unexpected failure, shown above the button. */
      formError?: string;
      /** Typed values, so the form keeps them after an error. */
      values?: { firstName: string; lastName: string };
      /** Set on success; a new value each save, so the form shows the toast again. */
      savedAt?: number;
    }
  | undefined;

const SAVE_FAILED = "Could not save your name. Please try again.";

// ---------------------------------------------------------------- edit name (US-03)

export async function updateNameAction(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  // Only the logged-in user's own row is ever updated: the id comes from the session, never the form.
  const user = await requireUser("/account/profile");

  const values = {
    firstName: String(formData.get("firstName") ?? ""),
    lastName: String(formData.get("lastName") ?? ""),
  };
  const parsed = profileNameSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<ProfileNameField, string>> = {};
    for (const issue of parsed.error.issues) {
      if (issue.code === "unrecognized_keys") return { formError: SAVE_FAILED, values };
      fieldErrors[issue.path[0] as ProfileNameField] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  const { firstName, lastName } = parsed.data;
  try {
    await prisma.user.update({
      where: { id: user.id },
      data: { firstName, lastName, name: fullName({ firstName, lastName }) },
    });
  } catch (err) {
    console.error("updateNameAction: update failed", err);
    return { formError: SAVE_FAILED, values };
  }

  // The header reads the 5-minute session cookie cache. Reading the session from the database
  // re-issues that cookie (nextCookies()) with the new name; ProfileForm then refreshes the page.
  await auth.api
    .getSession({ headers: await headers(), query: { disableCookieCache: true } })
    .catch((err) => console.error("updateNameAction: session refresh failed", err));
  revalidatePath("/", "layout");

  return { savedAt: Date.now() };
}
