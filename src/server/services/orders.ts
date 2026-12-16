import "server-only";
import { prisma } from "@/lib/db";
import { nextOrderNumber, orderDatePart, orderNumberPrefix, type OrderDraft } from "@/server/domain/checkout";

export type Shipping = { shippingName: string; shippingAddress: string; shippingPhone: string };

const MAX_TRIES = 5;

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === "P2002";

/**
 * Saves a `PENDING` order with one `AWAITING_PAYMENT` merchant order per merchant and its items
 * (US-14, FR-ORD-03), all in one transaction. Stock is not touched: it is reduced only when the payment
 * webhook confirms the order (US-16). The order number is the next one of the day; if two checkouts
 * take the same number at once, the unique index refuses one and it tries again with the next number.
 */
export async function createPendingOrder(customerId: string, shipping: Shipping, draft: OrderDraft) {
  const datePart = orderDatePart(new Date());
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
