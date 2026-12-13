"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { merchantReviewSchema } from "@/lib/validation/merchant-review";
import { REVIEW_TRANSITIONS, type MerchantReviewAction } from "@/server/domain/merchant";
import { requireAdmin } from "@/server/auth/session";
import { statusLabel } from "@/lib/status";

export type ReviewState =
  | {
      /** Shown under the reason field. */
      reasonError?: string;
      /** Shown in the dialog. */
      formError?: string;
      /** The typed reason, so the dialog keeps it after an error. */
      reason?: string;
      /** Set on success; a new value each time, so the dialog shows the toast again. */
      savedAt?: number;
      /** Toast text on success. */
      message?: string;
    }
  | undefined;

const DONE: Record<MerchantReviewAction, string> = {
  approve: "Merchant approved.",
  reject: "Application rejected.",
  suspend: "Merchant suspended.",
  reactivate: "Merchant reactivated.",
};
const NOT_FOUND = "This application no longer exists. Refresh the page.";
const CHANGED = "This application changed since you opened it. Refresh the page and review it again.";
const OWN = "You cannot review your own application.";
const SAVE_FAILED = "Could not save. Please try again.";

// ---------------------------------------------------------------- merchant review (US-07)

/**
 * Approve, reject, suspend or reactivate a merchant profile. One guarded update: it changes the row
 * only if the status is still the one the action starts from AND nothing changed since the admin
 * opened it, so two admins (or an admin and the applicant) can never overwrite each other.
 * The user's role is never touched: /merchant access follows the profile status (US-04).
 */
export async function reviewMerchantAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  // Admin check first, before reading any input.
  const admin = await requireAdmin("/admin/merchants");

  const reason = String(formData.get("reason") ?? "");
  const parsed = merchantReviewSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    const issue = parsed.error.issues.find((i) => i.path[0] === "reason");
    // Anything else wrong (id, action, seen, extra fields) only happens when the form was tampered with.
    if (!issue || parsed.error.issues.some((i) => i.path[0] !== "reason")) return { formError: SAVE_FAILED, reason };
    return { reasonError: issue.message, reason };
  }

  const { id, action, seen } = parsed.data;
  const transition = REVIEW_TRANSITIONS[action];

  const profile = await prisma.merchantProfile.findUnique({ where: { id }, select: { userId: true } });
  if (!profile) return { formError: NOT_FOUND, reason };
  // An account can be made admin after it applied; it must not decide on its own store.
  if (profile.userId === admin.id) return { formError: OWN, reason };

  const now = new Date();
  try {
    const { count } = await prisma.merchantProfile.updateMany({
      where: {
        id,
        status: transition.from,
        // updatedAt is stored to the microsecond but read to the millisecond: match that millisecond.
        updatedAt: { gte: seen, lt: new Date(seen.getTime() + 1) },
      },
      data: {
        status: transition.to,
        rejectionReason: parsed.data.reason,
        reviewedById: admin.id,
        reviewedAt: now,
        ...(action === "approve" ? { approvedAt: now } : {}),
      },
    });
    if (count === 0) {
      const current = await prisma.merchantProfile.findUnique({ where: { id }, select: { status: true } });
      if (!current) return { formError: NOT_FOUND, reason };
      if (current.status !== transition.from) {
        return {
          formError: `This merchant is already ${statusLabel(current.status).toLowerCase()}. Another admin may have handled it.`,
          reason,
        };
      }
      return { formError: CHANGED, reason };
    }
  } catch (err) {
    console.error("reviewMerchantAction: update failed", err);
    return { formError: SAVE_FAILED, reason };
  }

  // The list, its counts, the sidebar badge, and the applicant's status page.
  revalidatePath("/admin", "layout");
  revalidatePath("/account/become-merchant");
  return { savedAt: Date.now(), message: DONE[action] };
}
