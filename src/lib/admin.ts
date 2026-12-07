import "server-only";
import { count, desc, eq, inArray, ne, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { affiliates, commissions, orders, referralClicks, user } from "@/db/schema";

export function listRecentOrders() {
  return db
    .select({
      id: orders.id,
      customer: user.email,
      total_cents: orders.totalCents,
      status: orders.status,
      created_at: orders.createdAt,
      affiliate_code: affiliates.code,
    })
    .from(orders)
    .innerJoin(user, eq(user.id, orders.userId))
    .leftJoin(affiliates, eq(affiliates.id, orders.affiliateId))
    .orderBy(desc(orders.createdAt))
    .limit(50);
}

export function listRecentCommissions() {
  return db
    .select({
      id: commissions.id,
      order_id: commissions.orderId,
      code: affiliates.code,
      amount_cents: commissions.amountCents,
      status: commissions.status,
      created_at: commissions.createdAt,
    })
    .from(commissions)
    .innerJoin(affiliates, eq(affiliates.id, commissions.affiliateId))
    .orderBy(desc(commissions.createdAt))
    .limit(50);
}

export function listAffiliatesWithStats() {
  return db
    .select({
      id: affiliates.id,
      code: affiliates.code,
      name: user.name,
      email: user.email,
      status: affiliates.status,
      clicks: sql<number>`(SELECT COUNT(*) FROM ${referralClicks} r WHERE r.affiliate_id = ${affiliates.id})`.mapWith(Number),
      orders: sql<number>`(SELECT COUNT(*) FROM ${orders} o WHERE o.affiliate_id = ${affiliates.id} AND o.status = 'paid')`.mapWith(
        Number,
      ),
      earned_cents:
        sql<number>`(SELECT COALESCE(SUM(c.amount_cents), 0) FROM ${commissions} c WHERE c.affiliate_id = ${affiliates.id} AND c.status <> 'void')`.mapWith(
          Number,
        ),
    })
    .from(affiliates)
    .innerJoin(user, eq(user.id, affiliates.userId))
    .orderBy(desc(affiliates.createdAt));
}

export async function getAdminTotals() {
  const [[revenue], [owed], [affiliateCount]] = await Promise.all([
    db.select({ n: sum(orders.totalCents).mapWith(Number) }).from(orders).where(eq(orders.status, "paid")),
    db
      .select({ n: sum(commissions.amountCents).mapWith(Number) })
      .from(commissions)
      .where(inArray(commissions.status, ["pending", "approved"])),
    db.select({ n: count() }).from(affiliates).where(ne(affiliates.status, "suspended")),
  ]);
  return { revenue: revenue.n ?? 0, owed: owed.n ?? 0, activeAffiliates: affiliateCount.n };
}
