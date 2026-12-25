import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { isFastDelivery, MAX_APPROVABLE_LISTED, returnWindowCutoff } from "@/server/domain/earnings";
import { selfReferralSignals, type SelfReferralSignal } from "@/server/domain/referral";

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

/** A user's newest logins; capped, so an account with very many cannot slow the page down. */
const deviceSelect = {
  orderBy: { createdAt: "desc" },
  take: 100,
  select: { ipAddress: true, userAgent: true },
} satisfies Prisma.User$sessionsArgs;

/** The affiliate's own paid orders compared with the referred one, newest first. */
const OWN_ORDERS_COMPARED = 50;

/** What selfReferralSignals compares. Read on the server only: the page gets just the signals. */
const commissionSelect = {
  id: true,
  amountCentavos: true,
  affiliate: {
    select: {
      code: true,
      gcashNumber: true,
      user: {
        select: {
          merchantProfile: { select: { contactNumber: true, gcashNumber: true } },
          orders: {
            // Paid only: unpaid orders are free to make and could push the real ones off the list.
            where: { paidAt: { not: null } },
            orderBy: { createdAt: "desc" },
            take: OWN_ORDERS_COMPARED,
            select: { shippingPhone: true, shippingAddress: true },
          },
          sessions: deviceSelect,
        },
      },
    },
  },
  merchantOrder: {
    select: {
      ...merchantOrderSelect,
      order: {
        select: {
          orderNumber: true,
          shippingPhone: true,
          shippingAddress: true,
          customer: {
            select: {
              merchantProfile: { select: { contactNumber: true, gcashNumber: true } },
              affiliateProfile: { select: { gcashNumber: true } },
              sessions: deviceSelect,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.CommissionSelect;

function commissionSignals({
  affiliate,
  merchantOrder: { order },
}: Prisma.CommissionGetPayload<{ select: typeof commissionSelect }>): SelfReferralSignal[] {
  const { merchantProfile, orders, sessions } = affiliate.user;
  const buyer = order.customer;
  return selfReferralSignals(
    {
      phones: [
        order.shippingPhone,
        ...(buyer.merchantProfile ? [buyer.merchantProfile.contactNumber, buyer.merchantProfile.gcashNumber] : []),
        ...(buyer.affiliateProfile ? [buyer.affiliateProfile.gcashNumber] : []),
      ],
      address: order.shippingAddress,
      devices: buyer.sessions,
    },
    {
      phones: [
        affiliate.gcashNumber,
        ...(merchantProfile ? [merchantProfile.contactNumber, merchantProfile.gcashNumber] : []),
        ...orders.map((o) => o.shippingPhone),
      ],
      addresses: orders.map((o) => o.shippingAddress),
      devices: sessions,
    },
  );
}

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
  /** Commissions only: signs that the buyer is the affiliate with a second account (TS-12b). */
  selfReferral: SelfReferralSignal[];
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
      select: commissionSelect,
    }),
  ]);

  const row = (
    kind: ApprovableItem["kind"],
    payee: string,
    item: { id: string; amountCentavos: number; merchantOrder: (typeof earnings)[number]["merchantOrder"] },
    selfReferral: SelfReferralSignal[] = [],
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
      selfReferral,
    };
  };

  return [
    ...earnings.map((e) => row("EARNING", e.merchantOrder.merchant.storeName, e)),
    ...commissions.map((c) => row("COMMISSION", c.affiliate.code ?? "Affiliate", c, commissionSignals(c))),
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
