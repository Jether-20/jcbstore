"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { merchantApplicationSchema, type MerchantField } from "@/lib/validation/merchant";
import { canApply, merchantApplyState } from "@/server/domain/merchant";
import { slugify } from "@/server/domain/slug";
import { requireUser } from "@/server/auth/session";

export type ApplicationValues = Record<MerchantField, string> & { gcashSameAsContact: boolean };

export type ApplicationState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<MerchantField, string>>;
      /** Shown above the button. */
      formError?: string;
      /** Typed values, so the form keeps them after an error. */
      values?: ApplicationValues;
    }
  | undefined;

const PAGE = "/account/become-merchant";
const NAME_TAKEN = "This store name is already taken.";
const SAVE_FAILED = "Could not send your application. Please try again.";
const FIELDS: MerchantField[] = ["storeName", "description", "contactNumber", "gcashNumber"];

const prismaCode = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err ? (err as { code: unknown }).code : undefined;

// ---------------------------------------------------------------- merchant application (US-06)

export async function applyAsMerchantAction(_prev: ApplicationState, formData: FormData): Promise<ApplicationState> {
  // Only the logged-in user's own application: the user id comes from the session, never the form.
  const user = await requireUser(PAGE);

  const values = {
    ...(Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as Record<MerchantField, string>),
    gcashSameAsContact: formData.get("gcashSameAsContact") === "on",
  };

  // Read the profile now, not from the page: the status may have changed since the form was opened.
  const profile = await prisma.merchantProfile.findUnique({ where: { userId: user.id }, select: { status: true } });
  const state = merchantApplyState(user.role, profile?.status ?? null);
  if (state === "admin") return { formError: "Admin accounts cannot apply as merchants.", values };
  // Pending, approved or suspended: nothing to send; the page shows the status.
  if (!canApply(state)) redirect(PAGE);

  const parsed = merchantApplicationSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<MerchantField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as MerchantField;
      // An unknown field (status, slug, userId…) or a bad checkbox only happens when the form was tampered with.
      if (issue.code === "unrecognized_keys" || !FIELDS.includes(field)) return { formError: SAVE_FAILED, values };
      fieldErrors[field] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  const { storeName, description, contactNumber, gcashNumber } = parsed.data;
  const data = { storeName, slug: slugify(storeName), description, contactNumber, gcashNumber };
  try {
    if (state === "apply") {
      await prisma.merchantProfile.create({ data: { ...data, userId: user.id, status: "PENDING" } });
    } else {
      // Applying again after a rejection reuses the same row (one profile per user). Only a row that
      // is still REJECTED is changed, so an admin's decision made meanwhile is never overwritten.
      await prisma.merchantProfile.updateMany({
        where: { userId: user.id, status: "REJECTED" },
        data: {
          ...data,
          status: "PENDING",
          rejectionReason: null,
          approvedAt: null,
          // The last decision was about the old application, not this one.
          reviewedById: null,
          reviewedAt: null,
        },
      });
    }
  } catch (err) {
    if (prismaCode(err) !== "P2002") {
      console.error("applyAsMerchantAction: save failed", err);
      return { formError: SAVE_FAILED, values };
    }
    // P2002: either this user already has a profile (double submit: the first request won), or the
    // store name (ignoring case) or its slug belongs to another store.
    const now = await prisma.merchantProfile.findUnique({ where: { userId: user.id }, select: { status: true } });
    if (!(state === "apply" && now)) return { fieldErrors: { storeName: NAME_TAKEN }, values };
  }

  revalidatePath("/account");
  redirect(PAGE);
}
