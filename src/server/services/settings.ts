import "server-only";
import { prisma } from "@/lib/db";
import type { RatesInput } from "@/lib/validation/settings";

/**
 * Saves the admin's rates (US-33, FR-ADM-05). Only the version the admin saw changes (guarded on
 * `updatedAt`), so two admins never overwrite each other. Rates are read when an order is paid,
 * so past order items keep their locked rates. Returns whether it saved.
 */
export async function updateRates(input: RatesInput): Promise<boolean> {
  // The page only has milliseconds; the column can hold microseconds (the row was inserted by SQL).
  const seen = new Date(input.updatedAt);
  const { count } = await prisma.setting.updateMany({
    where: { id: 1, updatedAt: { gte: seen, lt: new Date(seen.getTime() + 1) } },
    data: {
      platformFeeBps: input.platformFee,
      defaultCommissionBps: input.defaultCommission,
      minCommissionBps: input.minCommission,
      maxCommissionBps: input.maxCommission,
    },
  });
  return count === 1;
}
