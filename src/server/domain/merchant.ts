/**
 * Who may send a merchant application (US-06, FR-MER-01, FR-MER-02). Pure: the page and the
 * server action load the user's role and profile, then ask this.
 *
 * - ADMIN: never (admin and merchant roles stay separate).
 * - No profile: may apply.
 * - PENDING or APPROVED: may not apply again (one application per user).
 * - REJECTED: may apply again, any number of times; the same profile row is reused.
 * - SUSPENDED: may not apply; only an admin can change it (US-07).
 */
export type MerchantApplyState = "apply" | "reapply" | "pending" | "approved" | "suspended" | "admin";

type Role = "CUSTOMER" | "ADMIN";
export type ProfileStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";

export function merchantApplyState(role: Role, profileStatus: ProfileStatus | null): MerchantApplyState {
  if (role === "ADMIN") return "admin";
  switch (profileStatus) {
    case null:
      return "apply";
    case "REJECTED":
      return "reapply";
    case "PENDING":
      return "pending";
    case "APPROVED":
      return "approved";
    case "SUSPENDED":
      return "suspended";
  }
}

/** True when the form may be shown and sent. */
export const canApply = (state: MerchantApplyState) => state === "apply" || state === "reapply";

// ---------------------------------------------------------------- admin review (US-07, FR-ADM-01)

/**
 * What an admin can do to a merchant profile, and the only status each action starts from:
 *
 *   approve    PENDING   → APPROVED
 *   reject     PENDING   → REJECTED   (reason required)
 *   suspend    APPROVED  → SUSPENDED  (reason required)
 *   reactivate SUSPENDED → APPROVED
 *
 * Access to /merchant/* follows the profile status (US-04); the user's role never changes.
 */
export type MerchantReviewAction = "approve" | "reject" | "suspend" | "reactivate";

export const REVIEW_TRANSITIONS: Record<
  MerchantReviewAction,
  { from: ProfileStatus; to: ProfileStatus; needsReason: boolean }
> = {
  approve: { from: "PENDING", to: "APPROVED", needsReason: false },
  reject: { from: "PENDING", to: "REJECTED", needsReason: true },
  suspend: { from: "APPROVED", to: "SUSPENDED", needsReason: true },
  reactivate: { from: "SUSPENDED", to: "APPROVED", needsReason: false },
};

/** The actions an admin may take on a profile with this status, in menu order. */
export function reviewActionsFor(status: ProfileStatus): MerchantReviewAction[] {
  return (Object.keys(REVIEW_TRANSITIONS) as MerchantReviewAction[]).filter(
    (a) => REVIEW_TRANSITIONS[a].from === status,
  );
}
