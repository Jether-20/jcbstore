"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { merchantReviewSchema } from "@/lib/validation/merchant-review";
import { REVIEW_TRANSITIONS, type MerchantReviewAction } from "@/server/domain/merchant";
import { codeBase, nextReferralCode } from "@/server/domain/affiliate";
import { requireAdmin } from "@/server/auth/session";
import { statusLabel } from "@/lib/status";
import type { ReviewState } from "@/lib/review-state";

const DONE: Record<MerchantReviewAction, string> = {
  approve: "Affiliate approved.",
  reject: "Application rejected.",
  suspend: "Affiliate suspended.",
  reactivate: "Affiliate reactivated.",
};
const NOT_FOUND = "This application no longer exists. Refresh the page.";
const CHANGED = "This application changed since you opened it. Refresh the page and review it again.";
const OWN = "You cannot review your own application.";
const SAVE_FAILED = "Could not save. Please try again.";
/** Tries for a free code when another approval takes the same one at the same moment. */
const CODE_TRIES = 3;

const prismaCode = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err ? (err as { code: unknown }).code : undefined;

/** The lowest free code for this first name (MARIA01, MARIA02…), read from the codes already given. */
async function freeCode(firstName: string) {
  const base = codeBase(firstName);
  // Only this base followed by digits (MARIA01, not MARIANA01), so a short base like "A" never reads
  // every code. The base is A–Z only (codeBase), and it is sent as a parameter, not pasted into SQL.
  const rows = await prisma.$queryRaw<{ code: string }[]>`
    SELECT code FROM affiliate_profiles WHERE code ~ ${`^${base}[0-9]+$`}`;
  return nextReferralCode(
    base,
    rows.map((r) => r.code),
  );
}

// ---------------------------------------------------------------- affiliate review (US-21)

/**
 * Approve, reject, suspend or reactivate an affiliate profile (FR-ADM-02). One guarded update, as
 * for merchants (US-07): it changes the row only if the status is still the one the action starts
 * from AND nothing changed since the admin opened it. Approving also gives the referral code; it is
 * never changed afterwards (a reactivated affiliate keeps theirs).
 */
export async function reviewAffiliateAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  // Admin check first, before reading any input.
  const admin = await requireAdmin("/admin/affiliates");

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

  const profile = await prisma.affiliateProfile.findUnique({
    where: { id },
    select: { userId: true, code: true, user: { select: { firstName: true } } },
  });
  if (!profile) return { formError: NOT_FOUND, reason };
  // An account can be made admin after it applied; it must not decide on its own application.
  if (profile.userId === admin.id) return { formError: OWN, reason };

  const now = new Date();
  try {
    for (let attempt = 1; ; attempt++) {
      // Only an approval of a profile without a code gives one.
      const code = action === "approve" && !profile.code ? await freeCode(profile.user.firstName) : undefined;
      try {
        const { count } = await prisma.affiliateProfile.updateMany({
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
            ...(code ? { code } : {}),
          },
        });
        if (count === 0) {
          const current = await prisma.affiliateProfile.findUnique({ where: { id }, select: { status: true } });
          if (!current) return { formError: NOT_FOUND, reason };
          if (current.status !== transition.from) {
            return {
              formError: `This affiliate is already ${statusLabel(current.status).toLowerCase()}. Another admin may have handled it.`,
              reason,
            };
          }
          return { formError: CHANGED, reason };
        }
        break;
      } catch (err) {
        // P2002 on the code: another approval took it at the same moment. Read the codes again.
        if (code && prismaCode(err) === "P2002" && attempt < CODE_TRIES) continue;
        throw err;
      }
    }
  } catch (err) {
    console.error("reviewAffiliateAction: update failed", err);
    return { formError: SAVE_FAILED, reason };
  }

  // The list, its counts, the sidebar badge, and the applicant's status page.
  revalidatePath("/admin", "layout");
  revalidatePath("/account/become-affiliate");
  return { savedAt: Date.now(), message: DONE[action] };
}
