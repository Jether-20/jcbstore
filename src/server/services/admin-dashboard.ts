import "server-only";
import { prisma } from "@/lib/db";

/**
 * Platform totals for the admin dashboard (US-36, FR-ADM-10). Admin only: callers check
 * requireAdmin.
 *
 * - Sales and platform fees count `PAID` orders only, so unpaid, cancelled and refunded orders are
 *   left out. Since US-44 a refund is refused once an item is approved or paid, so no money is paid
 *   out on a refunded order and there is no platform loss to show.
 * - Owed is every `APPROVED` earning and commission: approved and not paid yet, including the ones
 *   already claimed by an open payout request, which are also shown on their own.
 */
export async function getAdminStats() {
  const paidOrder = { status: "PAID" as const };
  const [sales, fees, merchants, affiliates, owedEarnings, owedCommissions, openPayouts] = await Promise.all([
    prisma.order.aggregate({ where: paidOrder, _sum: { totalCentavos: true }, _count: true }),
    prisma.orderItem.aggregate({
      where: { merchantOrder: { order: paidOrder } },
      _sum: { platformFeeCentavos: true },
    }),
    prisma.merchantProfile.count({ where: { status: "APPROVED" } }),
    prisma.affiliateProfile.count({ where: { status: "APPROVED" } }),
    prisma.merchantEarning.aggregate({ where: { status: "APPROVED" }, _sum: { amountCentavos: true } }),
    prisma.commission.aggregate({ where: { status: "APPROVED" }, _sum: { amountCentavos: true } }),
    prisma.payout.aggregate({ where: { status: "REQUESTED" }, _sum: { amountCentavos: true }, _count: true }),
  ]);
  const owedToMerchantsCentavos = owedEarnings._sum.amountCentavos ?? 0;
  const owedToAffiliatesCentavos = owedCommissions._sum.amountCentavos ?? 0;
  return {
    salesCentavos: sales._sum.totalCentavos ?? 0,
    paidOrders: sales._count,
    platformFeesCentavos: fees._sum.platformFeeCentavos ?? 0,
    approvedMerchants: merchants,
    approvedAffiliates: affiliates,
    owedCentavos: owedToMerchantsCentavos + owedToAffiliatesCentavos,
    owedToMerchantsCentavos,
    owedToAffiliatesCentavos,
    openPayoutRequests: openPayouts._count,
    openPayoutCentavos: openPayouts._sum.amountCentavos ?? 0,
  };
}
