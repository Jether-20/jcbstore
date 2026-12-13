import "server-only";
import { prisma } from "@/lib/db";

/** Platform settings: the one row created by the merchant_products migration (docs/04 3.3). */
export function getSettings() {
  return prisma.setting.findUniqueOrThrow({ where: { id: 1 } });
}
