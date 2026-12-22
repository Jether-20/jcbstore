import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { isGcashReferenceUsed } from "@/server/services/gcash-references";
import { isRecentGcashChange } from "@/server/domain/payout";

type Db = Prisma.TransactionClient;

/** `/admin/payouts` lists up to 100 open requests (oldest first) and the newest 50 paid ones. */
export const OPEN_PAYOUTS_LISTED = 100;
export const PAID_PAYOUTS_LISTED = 50;
export const CANCELLED_PAYOUTS_LISTED = 20;

const listSelect = {
  id: true,
  payeeType: true,
  amountCentavos: true,
  gcashNumber: true,
  status: true,
  reference: true,
  requestedAt: true,
  paidAt: true,
  cancelledAt: true,
  cancelReason: true,
  merchant: { select: { storeName: true, gcashChangedAt: true } },
  affiliate: { select: { code: true } },
} as const;

/**
 * Payout requests for the admin (US-31, FR-ADM-08): open ones first, oldest request first, then
 * paid ones, newest payment first, then the newest cancelled ones (US-42). Admin only: callers check requireAdmin.
 */
export async function listPayoutsForAdmin() {
  const [open, paid, cancelled] = await Promise.all([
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
    prisma.payout.findMany({
      where: { status: "CANCELLED" },
      orderBy: [{ cancelledAt: "desc" }, { id: "desc" }],
      take: CANCELLED_PAYOUTS_LISTED,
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
    cancelledAt: p.cancelledAt,
    cancelReason: p.cancelReason,
    // US-38 security review L1: the merchant changed the GCash number shortly before (or after) asking.
    gcashChangedAt:
      p.status === "REQUESTED" && isRecentGcashChange(p.merchant?.gcashChangedAt ?? null, p.requestedAt)
        ? p.merchant!.gcashChangedAt
        : null,
  });
  return { open: open.map(row), paid: paid.map(row), cancelled: cancelled.map(row) };
}

type Refusal = "NOT_FOUND" | "ALREADY_PAID" | "CANCELLED" | "PAYEE_NOT_APPROVED" | "AMOUNT_CHANGED";

export type CheckPayoutResult = { ok: true; amountCentavos: number } | { ok: false; reason: Refusal };

export type MarkPaidResult =
  | { ok: true; amountCentavos: number; items: number; payeeType: "MERCHANT" | "AFFILIATE" }
  | { ok: false; reason: Refusal | "DUPLICATE_REFERENCE" };

class Refused extends Error {
  constructor(readonly reason: Refusal) {
    super(reason);
  }
}

type PayoutRow = {
  status: "REQUESTED" | "PAID" | "CANCELLED";
  payee_type: "MERCHANT" | "AFFILIATE";
  merchant_id: string | null;
  affiliate_id: string | null;
  amount_centavos: number;
};

/** The reference is already saved on a refund or a returned payment (US-43, US-41). */
class DuplicateReference extends Error {}

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === "P2002";

/**
 * The checks before a payout may be paid (US-31, docs/04 Payouts): still `REQUESTED`, the payee
 * still `APPROVED`, and every item in it still `APPROVED`, owned by the payee, with a sum equal to
 * the requested amount. With `lock`, the payout row is locked `FOR UPDATE` and then the payee's
 * profile `FOR SHARE` (always in that order), so the answer holds until the transaction ends.
 * Throws Refused; returns what the update needs.
 */
async function verifyPayable(db: Db, payoutId: string, lock: boolean) {
  const [payout] = lock
    ? await db.$queryRaw<PayoutRow[]>`
        SELECT status, payee_type, merchant_id, affiliate_id, amount_centavos
        FROM payouts WHERE id = ${payoutId}::uuid FOR UPDATE`
    : await db.$queryRaw<PayoutRow[]>`
        SELECT status, payee_type, merchant_id, affiliate_id, amount_centavos
        FROM payouts WHERE id = ${payoutId}::uuid`;
  if (!payout) throw new Refused("NOT_FOUND");
  // A cancelled request says so (US-42 security review M1): "already paid" could make an admin who
  // already sent the money think a colleague recorded it, while the items went back to the balance.
  if (payout.status === "CANCELLED") throw new Refused("CANCELLED");
  if (payout.status !== "REQUESTED") throw new Refused("ALREADY_PAID");

  const merchant = payout.payee_type === "MERCHANT";
  const payeeId = (merchant ? payout.merchant_id : payout.affiliate_id) ?? "";
  const [profile] = merchant
    ? lock
      ? await db.$queryRaw<{ status: string }[]>`
          SELECT status FROM merchant_profiles WHERE id = ${payeeId}::uuid FOR SHARE`
      : await db.$queryRaw<{ status: string }[]>`SELECT status FROM merchant_profiles WHERE id = ${payeeId}::uuid`
    : lock
      ? await db.$queryRaw<{ status: string }[]>`
          SELECT status FROM affiliate_profiles WHERE id = ${payeeId}::uuid FOR SHARE`
      : await db.$queryRaw<{ status: string }[]>`SELECT status FROM affiliate_profiles WHERE id = ${payeeId}::uuid`;
  if (profile?.status !== "APPROVED") throw new Refused("PAYEE_NOT_APPROVED");

  // Items of this payout and this payee only (defence in depth: requestPayout keeps that true).
  const owner = merchant ? { merchantId: payeeId } : { affiliateId: payeeId };
  const where = { payoutId, ...owner };
  const args = { where, _sum: { amountCentavos: true }, _count: { _all: true } } as const;
  const approvedArgs = { ...args, where: { ...where, status: "APPROVED" as const } };
  // One after the other: an interactive transaction runs on one connection.
  const all = merchant ? await db.merchantEarning.aggregate(args) : await db.commission.aggregate(args);
  const approved = merchant
    ? await db.merchantEarning.aggregate(approvedArgs)
    : await db.commission.aggregate(approvedArgs);
  const items = all._count._all;
  if (items === 0 || approved._count._all !== items || (approved._sum.amountCentavos ?? 0) !== payout.amount_centavos) {
    throw new Refused("AMOUNT_CHANGED");
  }
  return { payout, merchant, items, itemWhere: approvedArgs.where };
}

/**
 * Read-only check the dialog runs before the admin sends money (US-31 security review): the same
 * checks as markPayoutPaid, without changing or locking anything.
 */
export async function checkPayout(payoutId: string): Promise<CheckPayoutResult> {
  try {
    const { payout } = await verifyPayable(prisma, payoutId, false);
    return { ok: true, amountCentavos: payout.amount_centavos };
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    throw err;
  }
}

/**
 * Marks a payout paid with the admin's GCash reference (US-31, FR-PAY-08, docs/04 Payouts), in one
 * transaction:
 *
 * 1. Lock the payout row, then the payee's profile, and run the checks of verifyPayable: two
 *    admins, a suspension or a refund (US-32) wait for each other.
 * 2. Set the items to `PAID` (guarded on this payout, the payee and `APPROVED`; the count must
 *    match, so a reversed item is never paid), then the payout with the reference and the date.
 * 3. A reference already saved on another payout is refused (unique index), so one transfer cannot
 *    settle two payouts.
 */
export async function markPayoutPaid(payoutId: string, reference: string, now = new Date()): Promise<MarkPaidResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const { payout, merchant, items, itemWhere } = await verifyPayable(tx, payoutId, true);
      const data = { status: "PAID" as const };
      const { count } = merchant
        ? await tx.merchantEarning.updateMany({ where: itemWhere, data })
        : await tx.commission.updateMany({ where: itemWhere, data });
      if (count !== items) throw new Refused("AMOUNT_CHANGED");

      // One GCash transfer settles one thing only (US-43 security review L2, US-41).
      if (await isGcashReferenceUsed(tx, reference)) throw new DuplicateReference();
      await tx.payout.update({ where: { id: payoutId }, data: { status: "PAID", reference, paidAt: now } });
      return { ok: true as const, amountCentavos: payout.amount_centavos, items, payeeType: payout.payee_type };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    if (err instanceof DuplicateReference || isUniqueViolation(err))
      return { ok: false, reason: "DUPLICATE_REFERENCE" };
    throw err;
  }
}

export type CancelPayoutResult =
  | { ok: true; amountCentavos: number; released: number; payeeType: "MERCHANT" | "AFFILIATE" }
  | { ok: false; reason: "NOT_FOUND" | "NOT_OPEN" };

/**
 * Cancels a payout request that cannot be paid (US-42, FR-ADM-08), in one transaction:
 *
 * 1. Lock the payout row `FOR UPDATE`, as markPayoutPaid does first, so a cancel and a payment of the
 *    same request wait for each other and only one wins. Only a `REQUESTED` payout is cancelled.
 * 2. Lock its items in id order (as a refund does), then release them: every earning or commission of this payout and payee that is not `PAID` gets
 *    `payoutId = null`, so the approved ones are back in the balance (and a refund of their orders is
 *    no longer blocked by US-32's open-request rule).
 * 3. Mark the payout `CANCELLED` with the date, the reason (shown to the payee) and the admin. The
 *    partial unique index only covers `REQUESTED`, so the payee may ask again.
 */
export async function cancelPayout(
  payoutId: string,
  adminId: string,
  reason: string,
  now = new Date(),
): Promise<CancelPayoutResult> {
  return prisma.$transaction(async (tx) => {
    const [payout] = await tx.$queryRaw<PayoutRow[]>`
      SELECT status, payee_type, merchant_id, affiliate_id, amount_centavos
      FROM payouts WHERE id = ${payoutId}::uuid FOR UPDATE`;
    if (!payout) return { ok: false, reason: "NOT_FOUND" };
    if (payout.status !== "REQUESTED") return { ok: false, reason: "NOT_OPEN" };

    const merchant = payout.payee_type === "MERCHANT";
    // Lock the items in id order before releasing them, the order a refund uses, so a cancel and a
    // refund of one of these orders never deadlock (US-42 security review L1).
    if (merchant) {
      await tx.$queryRaw`SELECT id FROM merchant_earnings WHERE payout_id = ${payoutId}::uuid ORDER BY id FOR UPDATE`;
    } else {
      await tx.$queryRaw`SELECT id FROM commissions WHERE payout_id = ${payoutId}::uuid ORDER BY id FOR UPDATE`;
    }
    const where = merchant
      ? { payoutId, merchantId: payout.merchant_id ?? "", status: { not: "PAID" as const } }
      : { payoutId, affiliateId: payout.affiliate_id ?? "", status: { not: "PAID" as const } };
    const data = { payoutId: null };
    const { count } = merchant
      ? await tx.merchantEarning.updateMany({ where, data })
      : await tx.commission.updateMany({ where, data });

    await tx.payout.update({
      where: { id: payoutId },
      data: { status: "CANCELLED", cancelledAt: now, cancelReason: reason, cancelledById: adminId },
    });
    return { ok: true, amountCentavos: payout.amount_centavos, released: count, payeeType: payout.payee_type };
  });
}
