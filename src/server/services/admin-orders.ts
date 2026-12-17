import "server-only";
import { prisma } from "@/lib/db";

/** Admin order lists show 10 orders per page (US-39, US-32). */
export const ADMIN_ORDERS_PER_PAGE = 10;

export function countAllOrders() {
  return prisma.order.count();
}

/** One page of all orders, newest first (FR-ADM-06). Admin only: callers check requireAdmin. */
export function listAllOrders(page: number) {
  return prisma.order.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ADMIN_ORDERS_PER_PAGE,
    take: ADMIN_ORDERS_PER_PAGE,
    select: {
      orderNumber: true,
      createdAt: true,
      status: true,
      totalCentavos: true,
      shippingName: true,
      _count: { select: { merchantOrders: true } },
    },
  });
}

/** One order with its merchant orders, items and money split, for the admin (FR-ADM-06, 09). */
export function getAdminOrder(orderNumber: string) {
  return prisma.order.findUnique({
    where: { orderNumber },
    select: {
      orderNumber: true,
      status: true,
      totalCentavos: true,
      createdAt: true,
      paidAt: true,
      cancelledAt: true,
      refundedAt: true,
      shippingName: true,
      shippingAddress: true,
      shippingPhone: true,
      customer: { select: { email: true } },
      affiliate: { select: { code: true } },
      merchantOrders: {
        orderBy: { merchant: { storeName: "asc" } },
        select: {
          id: true,
          status: true,
          subtotalCentavos: true,
          shippedAt: true,
          deliveredAt: true,
          merchant: { select: { storeName: true } },
          items: {
            orderBy: [{ productName: "asc" }, { id: "asc" }],
            select: {
              id: true,
              productName: true,
              unitPriceCentavos: true,
              quantity: true,
              lineTotalCentavos: true,
              platformFeeCentavos: true,
              commissionCentavos: true,
              merchantEarningCentavos: true,
            },
          },
        },
      },
    },
  });
}

/**
 * An admin marks a SHIPPED merchant order DELIVERED when the merchant does not (US-39, FR-ADM-09).
 * Only a merchant order still SHIPPED, of a PAID order, changes. The merchant's 24-hour wait does
 * not apply: the admin is the remedy. Returns whether it changed.
 */
export async function markDeliveredByAdmin(id: string, now = new Date()): Promise<boolean> {
  const { count } = await prisma.merchantOrder.updateMany({
    where: { id, status: "SHIPPED", order: { status: "PAID" } },
    data: { status: "DELIVERED", deliveredAt: now },
  });
  return count === 1;
}
