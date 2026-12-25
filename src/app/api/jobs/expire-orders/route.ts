import { handleSchedule } from "@vercel/schedules";
import { expireUnpaidOrders } from "@/server/services/expire-orders";

/**
 * Hourly job (vercel.json `schedules`, TS-12b): cancels orders not paid within 24 hours. On Vercel
 * its schedule trigger makes it private: it has no public URL. Running it twice, or at any time, is
 * harmless, as it only cancels orders that are already too old.
 */
export const POST = handleSchedule(async () => {
  await expireUnpaidOrders();
});
