"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { profileSchema, type ProfileField } from "@/lib/validation/profile";
import { todayInManila } from "@/server/domain/age";
import { fullName } from "@/server/domain/names";
import { requireUser } from "@/server/auth/session";

export type ProfileValues = Record<ProfileField, string>;

export type ProfileState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<ProfileField, string>>;
      /** Unexpected failure, shown above the button. */
      formError?: string;
      /** Typed values, so the form keeps them after an error. */
      values?: ProfileValues;
      /** Set on success; a new value each save, so the form shows the toast again. */
      savedAt?: number;
    }
  | undefined;

const SAVE_FAILED = "Could not save your profile. Please try again.";
const FIELDS: ProfileField[] = ["firstName", "middleName", "lastName", "birthDate", "maritalStatus"];

// ---------------------------------------------------------------- personal information (US-03, US-03a)

export async function updateProfileAction(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  // Only the logged-in user's own row is ever updated: the id comes from the session, never the form.
  const user = await requireUser("/account/profile");

  const values = Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as ProfileValues;
  const parsed = profileSchema(todayInManila()).safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<ProfileField, string>> = {};
    for (const issue of parsed.error.issues) {
      if (issue.code === "unrecognized_keys") return { formError: SAVE_FAILED, values };
      fieldErrors[issue.path[0] as ProfileField] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  const { firstName, middleName, lastName, birthDate, maritalStatus } = parsed.data;
  try {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        firstName,
        middleName,
        lastName,
        // Display name stays "First Last" (docs/04 3.3); the middle name is kept separately.
        name: fullName({ firstName, lastName }),
        birthDate: birthDate ? new Date(`${birthDate}T00:00:00Z`) : null,
        maritalStatus,
      },
    });
  } catch (err) {
    console.error("updateProfileAction: update failed", err);
    return { formError: SAVE_FAILED, values };
  }

  // The header reads the 5-minute session cookie cache. Reading the session from the database
  // re-issues that cookie (nextCookies()) with the new name; ProfileForm then refreshes the page.
  await auth.api
    .getSession({ headers: await headers(), query: { disableCookieCache: true } })
    .catch((err) => console.error("updateProfileAction: session refresh failed", err));
  revalidatePath("/", "layout");

  return { savedAt: Date.now() };
}
