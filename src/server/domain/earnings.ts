// Earning and commission approval (US-29, docs/04 4.4). Pure rules: no database.

const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/**
 * Only merchant orders delivered at or before this moment have left the return window: an item is
 * approvable once `returnWindowDays` full days have passed since delivery.
 */
export function returnWindowCutoff(returnWindowDays: number, now = new Date()): Date {
  return new Date(now.getTime() - returnWindowDays * DAY_MS);
}

/** The return window as people read it (US-44): "24 hours" for one day, else "N days". */
export function formatReturnWindow(returnWindowDays: number): string {
  return returnWindowDays === 1 ? "24 hours" : `${returnWindowDays} days`;
}

/**
 * A delivery this soon after shipping is flagged for a closer look (US-27 security review): the
 * merchant alone decides "delivered", which starts the return window.
 */
export const FAST_DELIVERY_HOURS = 48;

/** Whether a merchant order was marked delivered within 48 hours of being shipped. */
export function isFastDelivery(shippedAt: Date | null, deliveredAt: Date | null): boolean {
  if (!shippedAt || !deliveredAt) return false;
  return deliveredAt.getTime() - shippedAt.getTime() < FAST_DELIVERY_HOURS * HOUR_MS;
}

/** Most items the admin list shows (and "Approve all" can approve) at once. */
export const MAX_APPROVABLE_LISTED = 100;
