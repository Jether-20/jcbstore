import { DAY_MS } from "@/server/domain/earnings";

/** How long before a payout request a GCash change is flagged to the admin (US-38 security review L1). */
export const GCASH_CHANGE_FLAG_DAYS = 7;

/**
 * True when the payee changed their GCash number within 7 days before this request, or after it.
 * The admin payouts page then flags the request, since a stolen session could change the number
 * and ask for a payout right away.
 */
export function isRecentGcashChange(gcashChangedAt: Date | null, requestedAt: Date): boolean {
  if (!gcashChangedAt) return false;
  return gcashChangedAt.getTime() >= requestedAt.getTime() - GCASH_CHANGE_FLAG_DAYS * DAY_MS;
}

/** Length of the reason an admin gives when cancelling a payout request (US-42); the payee sees it. */
export const CANCEL_REASON_MIN = 5;
export const CANCEL_REASON_MAX = 200;
