import "server-only";
import { prisma } from "@/lib/db";

/** `/admin/payouts` lists up to 100 open requests (oldest first) and the newest 50 paid ones. */
export const OPEN_PAYOUTS_LISTED = 100;
export const PAID_PAYOUTS_LISTED = 50;

const listSelect = {
  id: true,
  payeeType: true,
  amountCentavos: true,
  gcashNumber: true,
  status: true,
  reference: true,
  requestedAt: true,
  paidAt: true,
  merchant: { select: { storeName: true } },
  affiliate: { select: { code: true } },
} as const;

/**
 * Payout requests for the admin (US-31, FR-ADM-08): open ones first, oldest request first, then
 * paid ones, newest payment first. Admin only: callers check requireAdmin.
 */
export async function listPayoutsForAdmin() {
  const [open, paid] = await Promise.all([
    prisma.payout.findMany({
      where: { status: "REQUESTED" },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
      take: OPEN_PAYOUTS_LISTED,
      select: listSelect,
    }),
    prisma.payout.findMany({
      where: { status: "PAID" },
      orderBy: [{ paidAt: "desc" }, { id: "desc" }],
      take: PAID_PAYOUTS_LISTED,
      select: listSelect,
    }),
  ]);
  const row = (p: (typeof open)[number]) => ({
    id: p.id,
    payeeType: p.payeeType,
    payee: p.payeeType === "MERCHANT" ? (p.merchant?.storeName ?? "Merchant") : (p.affiliate?.code ?? "Affiliate"),
    amountCentavos: p.amountCentavos,
    gcashNumber: p.gcashNumber,
    reference: p.reference,
    requestedAt: p.requestedAt,
    paidAt: p.paidAt,
  });
  return { open: open.map(row), paid: paid.map(row) };
}

export type MarkPaidResult =
  | { ok: true; amountCentavos: number; items: number; payeeType: "MERCHANT" | "AFFILIATE" }
  | { ok: false; reason: "NOT_FOUND" | "ALREADY_PAID" | "PAYEE_NOT_APPROVED" | "AMOUNT_CHANGED" };

class Refused extends Error {
  constructor(readonly reason: Extract<MarkPaidResult, { ok: false }>["reason"]) {
    super(reason);
  }
}

type LockedPayout = {
  status: "REQUESTED" | "PAID";
  payee_type: "MERCHANT" | "AFFILIATE";
  merchant_id: string | null;
  affiliate_id: string | null;
  amount_centavos: number;
};

/**
 * Marks a payout paid with the admin's GCash reference (US-31, FR-PAY-08, docs/04 Payouts), in one
 * transaction:
 *
 * 1. Lock the payout row (`FOR UPDATE`), so two admins, or a refund (US-32), wait for each other.
 * 2. Refuse unless it is still `REQUESTED` (paid only once) and the payee is still `APPROVED`.
 * 3. Refuse unless every item in it is still `APPROVED` and their sum equals the requested amount,
 *    so a reversed item is never paid.
 * 4. Set the items to `PAID` (guarded on this payout and `APPROVED`), then the payout with the
 *    reference and the date.
 */
export async function markPayoutPaid(payoutId: string, reference: string, now = new Date()): Promise<MarkPaidResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const [payout] = await tx.$queryRaw<LockedPayout[]>`
        SELECT status, payee_type, merchant_id, affiliate_id, amount_centavos
        FROM payouts WHERE id = ${payoutId}::uuid FOR UPDATE`;
      if (!payout) throw new Refused("NOT_FOUND");
      if (payout.status !== "REQUESTED") throw new Refused("ALREADY_PAID");

      const merchant = payout.payee_type === "MERCHANT";
      const profile = merchant
        ? await tx.merchantProfile.findUnique({ where: { id: payout.merchant_id ?? "" }, select: { status: true } })
        : await tx.affiliateProfile.findUnique({ where: { id: payout.affiliate_id ?? "" }, select: { status: true } });
      if (profile?.status !== "APPROVED") throw new Refused("PAYEE_NOT_APPROVED");

      const args = { where: { payoutId }, _sum: { amountCentavos: true }, _count: { _all: true } } as const;
      const approvedArgs = { ...args, where: { payoutId, status: "APPROVED" as const } };
      // One after the other: an interactive transaction runs on one connection.
      const all = merchant ? await tx.merchantEarning.aggregate(args) : await tx.commission.aggregate(args);
      const approved = merchant
        ? await tx.merchantEarning.aggregate(approvedArgs)
        : await tx.commission.aggregate(approvedArgs);
      const items = all._count._all;
      if (
        items === 0 ||
        approved._count._all !== items ||
        (approved._sum.amountCentavos ?? 0) !== payout.amount_centavos
      ) {
        throw new Refused("AMOUNT_CHANGED");
      }

      const where = { payoutId, status: "APPROVED" as const };
      const data = { status: "PAID" as const };
      const { count } = merchant
        ? await tx.merchantEarning.updateMany({ where, data })
        : await tx.commission.updateMany({ where, data });
      if (count !== items) throw new Refused("AMOUNT_CHANGED");

      await tx.payout.update({ where: { id: payoutId }, data: { status: "PAID", reference, paidAt: now } });
      return { ok: true as const, amountCentavos: payout.amount_centavos, items, payeeType: payout.payee_type };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    throw err;
  }
}
