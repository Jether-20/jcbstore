import "server-only";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { earningTotals, productSummary } from "@/server/domain/affiliate";
import { formatPeso } from "@/server/domain/money";

/** The commission list shows 10 commissions per page (US-25); the dashboard shows the newest 5 (US-30). */
export const COMMISSIONS_PER_PAGE = 10;
export const RECENT_COMMISSIONS = 5;

/**
 * An affiliate's numbers (US-25, FR-AFF-07): recorded clicks, referred orders (paid only),
 * and commission totals by status. Every query filters on this affiliate's id.
 */
export async function getAffiliateStats(affiliateId: string) {
  const [clicks, orders, grouped] = await Promise.all([
    prisma.referralClick.count({ where: { affiliateId } }),
    prisma.order.count({ where: { affiliateId, status: "PAID" } }),
    prisma.commission.groupBy({ by: ["status"], where: { affiliateId }, _sum: { amountCentavos: true } }),
  ]);
  return {
    clicks,
    orders,
    earnings: earningTotals(grouped.map((g) => ({ status: g.status, amountCentavos: g._sum.amountCentavos }))),
  };
}

export function countCommissions(affiliateId: string) {
  return prisma.commission.count({ where: { affiliateId } });
}

/** One page of the affiliate's own commissions, newest first, with the merchant order's first product. */
export function listCommissions(affiliateId: string, page: number, perPage = COMMISSIONS_PER_PAGE) {
  return prisma.commission.findMany({
    where: { affiliateId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * perPage,
    take: perPage,
    select: {
      id: true,
      createdAt: true,
      amountCentavos: true,
      status: true,
      merchantOrder: {
        select: {
          items: { orderBy: [{ productName: "asc" }, { id: "asc" }], take: 1, select: { productName: true } },
          _count: { select: { items: true } },
        },
      },
    },
  });
}

/** Commissions as list rows (US-25): date, first product, amount and status. */
export function commissionRows(commissions: Awaited<ReturnType<typeof listCommissions>>) {
  return commissions.map((c) => ({
    id: c.id,
    date: formatDateTime(c.createdAt),
    product: productSummary(c.merchantOrder.items[0]?.productName, c.merchantOrder._count.items),
    amount: formatPeso(c.amountCentavos),
    status: c.status,
  }));
}
