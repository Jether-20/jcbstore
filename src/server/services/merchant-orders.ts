import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { MIN_HOURS_SHIPPED_TO_DELIVERED, ORDER_TABS, nextStatus, type OrderTab } from "@/server/domain/fulfillment";

/** Merchant order lists show 10 per page (US-27). */
export const MERCHANT_ORDERS_PER_PAGE = 10;

/** How many of the merchant's own merchant orders are in each tab. */
export async function countMerchantOrdersByStatus(merchantId: string): Promise<Record<OrderTab, number>> {
  const rows = await prisma.merchantOrder.groupBy({
    by: ["status"],
    where: { merchantId, status: { in: [...ORDER_TABS] } },
    _count: { _all: true },
  });
  const counts = Object.fromEntries(ORDER_TABS.map((s) => [s, 0])) as Record<OrderTab, number>;
  for (const row of rows) counts[row.status as OrderTab] = row._count._all;
  return counts;
}

/** The fields a merchant order list row needs (US-27, US-28). */
const listSelect = {
  id: true,
  status: true,
  subtotalCentavos: true,
  order: { select: { orderNumber: true, paidAt: true, shippingName: true } },
  _count: { select: { items: true } },
} as const;

/** One page of the merchant's own merchant orders in one status, newest first. */
export function listMerchantOrders(merchantId: string, status: OrderTab, page: number) {
  return prisma.merchantOrder.findMany({
    where: { merchantId, status },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * MERCHANT_ORDERS_PER_PAGE,
    take: MERCHANT_ORDERS_PER_PAGE,
    select: listSelect,
  });
}

/**
 * The merchant's oldest `TO_SHIP` orders, oldest payment first, for the dashboard (US-28). Only
 * this merchant's own; a `TO_SHIP` merchant order always belongs to a `PAID` order.
 */
export function listOldestToShip(merchantId: string, take: number) {
  return prisma.merchantOrder.findMany({
    where: { merchantId, status: "TO_SHIP" },
    orderBy: [{ order: { paidAt: "asc" } }, { id: "asc" }],
    take: Math.min(Math.max(1, take), MAX_TO_SHIP_LISTED),
    select: listSelect,
  });
}

/** listOldestToShip never returns more than this, whatever a caller asks for. */
const MAX_TO_SHIP_LISTED = 10;

/** One merchant order as the list queries return it. */
export type MerchantOrderListItem = Prisma.MerchantOrderGetPayload<{ select: typeof listSelect }>;

export type MerchantOrderRow = {
  id: string;
  href: string;
  orderNumber: string;
  paid: string;
  customer: string;
  items: string;
  subtotal: string;
  status: string;
};

/** Merchant orders as list rows: order number, paid date, customer, item count, subtotal, status. */
export function merchantOrderRows(orders: MerchantOrderListItem[]): MerchantOrderRow[] {
  return orders.map((mo) => ({
    id: mo.id,
    href: `/merchant/orders/${mo.id}`,
    orderNumber: mo.order.orderNumber,
    paid: mo.order.paidAt ? formatDateTime(mo.order.paidAt) : "—",
    customer: mo.order.shippingName,
    items: `${mo._count.items} ${mo._count.items === 1 ? "item" : "items"}`,
    subtotal: formatPeso(mo.subtotalCentavos),
    status: mo.status,
  }));
}

/**
 * One of the merchant's own merchant orders with the shipping details and items, or null. Another
 * store's merchant order gives null, the same as an unknown one (FR-MER-06, NFR-SEC-02). Unpaid
 * and cancelled ones are not shown.
 */
export function getMerchantOrder(merchantId: string, id: string) {
  return prisma.merchantOrder.findFirst({
    where: { id, merchantId, status: { in: [...ORDER_TABS] } },
    select: {
      id: true,
      status: true,
      subtotalCentavos: true,
      shippedAt: true,
      deliveredAt: true,
      updatedAt: true,
      order: {
        select: {
          orderNumber: true,
          paidAt: true,
          shippingName: true,
          shippingAddress: true,
          shippingPhone: true,
        },
      },
      items: {
        orderBy: [{ productName: "asc" }, { id: "asc" }],
        select: { id: true, productName: true, unitPriceCentavos: true, quantity: true, lineTotalCentavos: true },
      },
    },
  });
}

/**
 * Moves a merchant order one step forward (US-27, docs/04 4.5), only if it is still in the status
 * the merchant saw (two tabs at once: the first change wins), belongs to this merchant and its order
 * is still PAID (a refunded order never moves). Delivered needs the order shipped at least 24 hours
 * ago. Saves the shipped or delivered date. Returns the new status, or null when nothing changed.
 */
export async function advanceMerchantOrder(merchantId: string, id: string, from: string, now = new Date()) {
  const to = nextStatus(from);
  if (!to) return null;
  const { count } = await prisma.merchantOrder.updateMany({
    where: {
      id,
      merchantId,
      status: from as "TO_SHIP" | "SHIPPED",
      order: { status: "PAID" },
      ...(to === "DELIVERED" && {
        shippedAt: { lte: new Date(now.getTime() - MIN_HOURS_SHIPPED_TO_DELIVERED * 60 * 60 * 1000) },
      }),
    },
    data: to === "SHIPPED" ? { status: to, shippedAt: now } : { status: to, deliveredAt: now },
  });
  return count === 1 ? to : null;
}
