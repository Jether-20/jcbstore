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
type ProfileStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";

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
