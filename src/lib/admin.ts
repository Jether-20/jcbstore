import "server-only";
import { prisma } from "@/lib/db";

export async function listRecentOrders() {
  const rows = await prisma.order.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      totalCents: true,
      status: true,
      createdAt: true,
      user: { select: { email: true } },
      affiliate: { select: { code: true } },
    },
  });
  return rows.map((o) => ({
    id: o.id,
    customer: o.user.email,
    total_cents: o.totalCents,
    status: o.status,
    created_at: o.createdAt,
    affiliate_code: o.affiliate?.code ?? null,
  }));
}

export async function listRecentCommissions() {
  const rows = await prisma.commission.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      orderId: true,
      amountCents: true,
      status: true,
      createdAt: true,
      affiliate: { select: { code: true } },
    },
  });
  return rows.map((c) => ({
    id: c.id,
    order_id: c.orderId,
    code: c.affiliate.code,
    amount_cents: c.amountCents,
    status: c.status,
    created_at: c.createdAt,
  }));
}

export async function listAffiliatesWithStats() {
  const [list, paidOrders, earned] = await Promise.all([
    prisma.affiliate.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        code: true,
        status: true,
        user: { select: { name: true, email: true } },
        _count: { select: { clicks: true } },
      },
    }),
    prisma.order.groupBy({
      by: ["affiliateId"],
      where: { status: "paid", affiliateId: { not: null } },
      _count: { _all: true },
    }),
    prisma.commission.groupBy({
      by: ["affiliateId"],
      where: { status: { not: "void" } },
      _sum: { amountCents: true },
    }),
  ]);
  const ordersBy = new Map(paidOrders.map((r) => [r.affiliateId, r._count._all]));
  const earnedBy = new Map(earned.map((r) => [r.affiliateId, r._sum.amountCents ?? 0]));

  return list.map((a) => ({
    id: a.id,
    code: a.code,
    name: a.user.name,
    email: a.user.email,
    status: a.status,
    clicks: a._count.clicks,
    orders: ordersBy.get(a.id) ?? 0,
    earned_cents: earnedBy.get(a.id) ?? 0,
  }));
}

export async function getAdminTotals() {
  const [revenue, owed, activeAffiliates] = await Promise.all([
    prisma.order.aggregate({ where: { status: "paid" }, _sum: { totalCents: true } }),
    prisma.commission.aggregate({
      where: { status: { in: ["pending", "approved"] } },
      _sum: { amountCents: true },
    }),
    prisma.affiliate.count({ where: { status: { not: "suspended" } } }),
  ]);
  return {
    revenue: revenue._sum.totalCents ?? 0,
    owed: owed._sum.amountCents ?? 0,
    activeAffiliates,
  };
}
