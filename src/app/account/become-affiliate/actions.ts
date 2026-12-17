"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { affiliateApplicationSchema, type AffiliateField } from "@/lib/validation/affiliate";
import { affiliateApplyState, canApply } from "@/server/domain/affiliate";
import { requireUser } from "@/server/auth/session";

export type AffiliateValues = { promotionNote: string; gcashNumber: string; acceptRules: boolean };

export type AffiliateApplicationState =
  | {
      /** One message per field, shown under that field. */
      fieldErrors?: Partial<Record<AffiliateField, string>>;
      /** Shown above the button. */
      formError?: string;
      /** Typed values, so the form keeps them after an error. */
      values?: AffiliateValues;
    }
  | undefined;

const PAGE = "/account/become-affiliate";
const SAVE_FAILED = "Could not send your application. Please try again.";
const FIELDS: AffiliateField[] = ["promotionNote", "gcashNumber", "acceptRules"];

const prismaCode = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err ? (err as { code: unknown }).code : undefined;

// ---------------------------------------------------------------- affiliate application (US-20)

export async function applyAsAffiliateAction(
  _prev: AffiliateApplicationState,
  formData: FormData,
): Promise<AffiliateApplicationState> {
  // Only the logged-in user's own application: the user id comes from the session, never the form.
  const user = await requireUser(PAGE);

  const values: AffiliateValues = {
    promotionNote: String(formData.get("promotionNote") ?? ""),
    gcashNumber: String(formData.get("gcashNumber") ?? ""),
    acceptRules: formData.get("acceptRules") === "on",
  };

  // Read the profile now, not from the page: the status may have changed since the form was opened.
  const profile = await prisma.affiliateProfile.findUnique({ where: { userId: user.id }, select: { status: true } });
  const state = affiliateApplyState(user.role, profile?.status ?? null);
  if (state === "admin") return { formError: "Admin accounts cannot apply as affiliates.", values };
  // Pending, approved or suspended: nothing to send; the page shows the status.
  if (!canApply(state)) redirect(PAGE);

  const parsed = affiliateApplicationSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const fieldErrors: Partial<Record<AffiliateField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as AffiliateField;
      // An unknown field (status, code, userId…) only happens when the form was tampered with.
      if (issue.code === "unrecognized_keys" || !FIELDS.includes(field)) return { formError: SAVE_FAILED, values };
      fieldErrors[field] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  const { promotionNote, gcashNumber } = parsed.data;
  try {
    if (state === "apply") {
      await prisma.affiliateProfile.create({
        data: { promotionNote, gcashNumber, userId: user.id, status: "PENDING" },
      });
    } else {
      // Applying again after a rejection reuses the same row (one profile per user). Only a row that
      // is still REJECTED is changed, so an admin's decision made meanwhile is never overwritten.
      await prisma.affiliateProfile.updateMany({
        where: { userId: user.id, status: "REJECTED" },
        data: {
          promotionNote,
          gcashNumber,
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
    // P2002: this user already has a profile (double submit: the first request won). Anything else failed.
    if (prismaCode(err) !== "P2002") {
      console.error("applyAsAffiliateAction: save failed", err);
      return { formError: SAVE_FAILED, values };
    }
  }

  revalidatePath("/account");
  redirect(PAGE);
}
