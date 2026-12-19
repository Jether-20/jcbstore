import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { isFastDelivery, MAX_APPROVABLE_LISTED, returnWindowCutoff } from "@/server/domain/earnings";

/**
 * An earning or commission the admin may approve (US-29, docs/04 Approval): still PENDING, its
 * merchant order DELIVERED at or before the cutoff, and the order still PAID (not refunded). The
 * same condition guards the approving update, so a stale page can never approve anything else.
 * The payee must still be APPROVED (US-29 security review): a suspended merchant or affiliate's
 * items wait until they are reactivated.
 */
function approvable(cutoff: Date) {
  return {
    status: "PENDING",
    merchantOrder: { status: "DELIVERED", deliveredAt: { lte: cutoff }, order: { status: "PAID" } },
  } satisfies Prisma.MerchantEarningWhereInput & Prisma.CommissionWhereInput;
}
const approvableEarning = (cutoff: Date) =>
  ({ ...approvable(cutoff), merchant: { status: "APPROVED" } }) satisfies Prisma.MerchantEarningWhereInput;
const approvableCommission = (cutoff: Date) =>
  ({ ...approvable(cutoff), affiliate: { status: "APPROVED" } }) satisfies Prisma.CommissionWhereInput;

const merchantOrderSelect = {
  shippedAt: true,
  deliveredAt: true,
  merchant: { select: { storeName: true } },
  order: { select: { orderNumber: true } },
} satisfies Prisma.MerchantOrderSelect;

export type ApprovableItem = {
  kind: "EARNING" | "COMMISSION";
  id: string;
  /** Store name for an earning, affiliate code for a commission. */
  payee: string;
  storeName: string;
  orderNumber: string;
  amountCentavos: number;
  shippedAt: Date | null;
  deliveredAt: Date;
  fastDelivery: boolean;
};

/**
 * Earnings and commissions past the return window, oldest delivery first, at most 100 (US-29,
 * FR-ADM-07). Admin only: callers check requireAdmin.
 */
export async function listApprovable(now = new Date()): Promise<ApprovableItem[]> {
  const { returnWindowDays } = await getSettings();
  const cutoff = returnWindowCutoff(returnWindowDays, now);
  const orderBy = [{ merchantOrder: { deliveredAt: "asc" } }, { id: "asc" }] as const;
  const [earnings, commissions] = await Promise.all([
    prisma.merchantEarning.findMany({
      where: approvableEarning(cutoff),
      orderBy: [...orderBy],
      take: MAX_APPROVABLE_LISTED,
      select: { id: true, amountCentavos: true, merchantOrder: { select: merchantOrderSelect } },
    }),
    prisma.commission.findMany({
      where: approvableCommission(cutoff),
      orderBy: [...orderBy],
      take: MAX_APPROVABLE_LISTED,
      select: {
        id: true,
        amountCentavos: true,
        affiliate: { select: { code: true } },
        merchantOrder: { select: merchantOrderSelect },
      },
    }),
  ]);

  const row = (
    kind: ApprovableItem["kind"],
    payee: string,
    item: { id: string; amountCentavos: number; merchantOrder: (typeof earnings)[number]["merchantOrder"] },
  ): ApprovableItem => {
    const { shippedAt, deliveredAt } = item.merchantOrder;
    return {
      kind,
      id: item.id,
      payee,
      storeName: item.merchantOrder.merchant.storeName,
      orderNumber: item.merchantOrder.order.orderNumber,
      amountCentavos: item.amountCentavos,
      shippedAt,
      // Never null here: the where clause requires a delivery date.
      deliveredAt: deliveredAt as Date,
      fastDelivery: isFastDelivery(shippedAt, deliveredAt),
    };
  };

  return [
    ...earnings.map((e) => row("EARNING", e.merchantOrder.merchant.storeName, e)),
    ...commissions.map((c) => row("COMMISSION", c.affiliate.code ?? "Affiliate", c)),
  ]
    .sort((a, b) => a.deliveredAt.getTime() - b.deliveredAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, MAX_APPROVABLE_LISTED);
}

/**
 * Approves the given earnings and commissions (US-29, FR-PAY-06). Each changes only if it is still
 * approvable now (checked again in the update itself, with the current return window), so items
 * still in the window, of refunded orders, or no longer PENDING are left alone. Returns how many
 * of each changed.
 */
export async function approveItems(
  ids: { earningIds: string[]; commissionIds: string[] },
  now = new Date(),
): Promise<{ earnings: number; commissions: number }> {
  const { returnWindowDays } = await getSettings();
  const cutoff = returnWindowCutoff(returnWindowDays, now);
  const data = { status: "APPROVED", approvedAt: now } as const;
  const [earnings, commissions] = await prisma.$transaction([
    prisma.merchantEarning.updateMany({ where: { ...approvableEarning(cutoff), id: { in: ids.earningIds } }, data }),
    prisma.commission.updateMany({ where: { ...approvableCommission(cutoff), id: { in: ids.commissionIds } }, data }),
  ]);
  return { earnings: earnings.count, commissions: commissions.count };
}
