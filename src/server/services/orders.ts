import "server-only";
import { prisma } from "@/lib/db";
import { nextOrderNumber, orderDatePart, orderNumberPrefix, type OrderDraft } from "@/server/domain/checkout";

export type Shipping = { shippingName: string; shippingAddress: string; shippingPhone: string };

const MAX_TRIES = 5;

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === "P2002";

/**
 * Saves a `PENDING` order with one `AWAITING_PAYMENT` merchant order per merchant and its items
 * (US-14, FR-ORD-03), all in one transaction. `affiliateId` is the referring affiliate, if any (US-24). Stock is not touched: it is reduced only when the payment
 * webhook confirms the order (US-16). The order number is the next one of the day; if two checkouts
 * take the same number at once, the unique index refuses one and it tries again with the next number.
 * `now` is the order date and gives the day in the number; only the demo activity seed (TS-13) sets it.
 */
export async function createPendingOrder(
  customerId: string,
  shipping: Shipping,
  draft: OrderDraft,
  affiliateId: string | null = null,
  now = new Date(),
) {
  const datePart = orderDatePart(now);
  const prefix = orderNumberPrefix(datePart);
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const last = await tx.order.findFirst({
          where: { orderNumber: { startsWith: prefix } },
          orderBy: { orderNumber: "desc" },
          select: { orderNumber: true },
        });
        return tx.order.create({
          data: {
            orderNumber: nextOrderNumber(datePart, last?.orderNumber ?? null),
            customerId,
            affiliateId,
            createdAt: now,
            status: "PENDING",
            totalCentavos: draft.totalCentavos,
            ...shipping,
            merchantOrders: {
              create: draft.merchantOrders.map((mo) => ({
                merchantId: mo.merchantId,
                status: "AWAITING_PAYMENT",
                subtotalCentavos: mo.subtotalCentavos,
                items: { create: mo.items },
              })),
            },
          },
          select: { id: true, orderNumber: true, totalCentavos: true },
        });
      });
    } catch (err) {
      if (!isUniqueViolation(err) || attempt >= MAX_TRIES) throw err;
    }
  }
}

// ---------------------------------------------------------------- customer orders (US-17)

/** Customer order lists show 10 orders per page. */
export const ORDERS_PER_PAGE = 10;

export function countCustomerOrders(customerId: string) {
  return prisma.order.count({ where: { customerId } });
}

/** One page of the customer's own orders, newest first (FR-ORD-09). */
export function listCustomerOrders(customerId: string, page: number) {
  return prisma.order.findMany({
    where: { customerId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ORDERS_PER_PAGE,
    take: ORDERS_PER_PAGE,
    select: {
      orderNumber: true,
      createdAt: true,
      totalCentavos: true,
      status: true,
      _count: { select: { unappliedPayments: { where: { refundedAt: null } } } },
    },
  });
}

/**
 * One of the customer's own orders with its merchant orders and items, or null. Another customer's
 * order number gives null, the same as an unknown one (FR-ORD-09, NFR-SEC-02).
 */
export function getCustomerOrder(customerId: string, orderNumber: string) {
  return prisma.order.findFirst({
    where: { orderNumber, customerId },
    select: {
      orderNumber: true,
      status: true,
      totalCentavos: true,
      createdAt: true,
      paidAt: true,
      cancelledAt: true,
      refundedAt: true,
      // US-41: payments received that could not be applied, to be returned (no admin details).
      unappliedPayments: {
        orderBy: { receivedAt: "asc" },
        select: { id: true, amountCentavos: true, reason: true, refundedAt: true },
      },
      shippingName: true,
      shippingAddress: true,
      shippingPhone: true,
      merchantOrders: {
        orderBy: { merchant: { storeName: "asc" } },
        select: {
          id: true,
          status: true,
          subtotalCentavos: true,
          merchant: { select: { storeName: true } },
          items: {
            orderBy: { productName: "asc" },
            select: {
              id: true,
              productName: true,
              unitPriceCentavos: true,
              quantity: true,
              lineTotalCentavos: true,
              product: { select: { slug: true, imageUrls: true, isActive: true } },
            },
          },
        },
      },
    },
  });
}
