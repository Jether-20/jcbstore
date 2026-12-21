import "server-only";
import { prisma } from "@/lib/db";
import { earningTotals } from "@/server/domain/affiliate";

/** Merchant order statuses that count as a sale; a refunded or cancelled one never does. */
const SOLD = ["TO_SHIP", "SHIPPED", "DELIVERED"] as const;

/** The dashboard lists the five oldest orders to ship (US-28). */
export const DASHBOARD_TO_SHIP = 5;

/**
 * A merchant's numbers (US-28, FR-MER-07): sales (subtotals of their merchant orders whose order
 * is `PAID`, so unpaid, cancelled and refunded orders are left out), how many orders wait to ship,
 * and earnings by status. Every query filters on this merchant's id.
 */
export async function getMerchantStats(merchantId: string) {
  const [sales, toShip, grouped] = await Promise.all([
    prisma.merchantOrder.aggregate({
      where: { merchantId, status: { in: [...SOLD] }, order: { status: "PAID" } },
      _sum: { subtotalCentavos: true },
    }),
    prisma.merchantOrder.count({ where: { merchantId, status: "TO_SHIP" } }),
    prisma.merchantEarning.groupBy({ by: ["status"], where: { merchantId }, _sum: { amountCentavos: true } }),
  ]);
  return {
    salesCentavos: sales._sum.subtotalCentavos ?? 0,
    toShip,
    earnings: earningTotals(grouped.map((g) => ({ status: g.status, amountCentavos: g._sum.amountCentavos }))),
  };
}
