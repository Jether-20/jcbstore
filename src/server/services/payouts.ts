import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/** Who a payout is for: a merchant (their earnings) or an affiliate (their commissions). */
export type Payee = { type: "MERCHANT"; id: string } | { type: "AFFILIATE"; id: string };

/** The payouts page lists the newest 50 requests. */
export const PAYOUTS_LISTED = 50;

type Db = Prisma.TransactionClient;

/** Approved items not yet in a payout: what a request takes (US-30, docs/04 Payouts). */
const READY = { status: "APPROVED", payoutId: null } as const;

const ownerOf = (payee: Payee) => (payee.type === "MERCHANT" ? { merchantId: payee.id } : { affiliateId: payee.id });

/** Total and count of this payee's items matching `where`. Every query filters on the payee's id. */
async function itemTotals(db: Db, payee: Payee, where: { status?: "APPROVED"; payoutId: string | null }) {
  const args = { _sum: { amountCentavos: true }, _count: { _all: true } } as const;
  const result =
    payee.type === "MERCHANT"
      ? await db.merchantEarning.aggregate({ where: { merchantId: payee.id, ...where }, ...args })
      : await db.commission.aggregate({ where: { affiliateId: payee.id, ...where }, ...args });
  return { centavos: result._sum.amountCentavos ?? 0, count: result._count._all };
}

/** The minimum payout from the settings row (US-35, FR-PAY-09; ₱500 by default). */
function minPayout(db: Db) {
  return db.setting.findUniqueOrThrow({ where: { id: 1 }, select: { minPayoutCentavos: true } });
}

async function profileOf(db: Db, payee: Payee) {
  const select = { gcashNumber: true, status: true } as const;
  return payee.type === "MERCHANT"
    ? db.merchantProfile.findUnique({ where: { id: payee.id }, select })
    : db.affiliateProfile.findUnique({ where: { id: payee.id }, select });
}

/**
 * The payouts page (US-30, FR-MER-08, FR-AFF-09): the approved, unpaid balance, the GCash number,
 * the open request if any, and past requests, newest first. Owner only: callers pass the id of the
 * signed-in user's own profile (NFR-SEC-08).
 */
export async function getPayoutOverview(payee: Payee) {
  const owner = ownerOf(payee);
  const [settings, profile, balance, open, payouts] = await Promise.all([
    minPayout(prisma),
    profileOf(prisma, payee),
    itemTotals(prisma, payee, READY),
    prisma.payout.findFirst({ where: { ...owner, status: "REQUESTED" }, select: { id: true } }),
    prisma.payout.findMany({
      where: owner,
      orderBy: [{ requestedAt: "desc" }, { id: "desc" }],
      take: PAYOUTS_LISTED,
      select: {
        id: true,
        amountCentavos: true,
        gcashNumber: true,
        status: true,
        reference: true,
        requestedAt: true,
        paidAt: true,
        cancelReason: true,
      },
    }),
  ]);
  return {
    gcashNumber: profile?.gcashNumber ?? "",
    balance,
    minPayoutCentavos: settings.minPayoutCentavos,
    hasOpenRequest: open !== null,
    payouts,
  };
}

export type RequestPayoutResult =
  | { ok: true; payoutId: string; amountCentavos: number; items: number }
  | {
      ok: false;
      reason: "OPEN_REQUEST" | "NOTHING_APPROVED" | "BALANCE_CHANGED" | "BELOW_MINIMUM" | "NOT_ALLOWED";
    };

class Refused extends Error {
  constructor(readonly reason: Extract<RequestPayoutResult, { ok: false }>["reason"]) {
    super(reason);
  }
}

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === "P2002";

/**
 * Requests a payout of every approved item not yet in a payout (US-30, docs/04 Payouts), in one
 * transaction:
 *
 * 1. Insert the REQUESTED payout with the GCash number as it is now. The partial unique index
 *    allows one open request per payee, so a second request (or a double submit) fails here.
 * 2. Claim the items with one guarded `updateMany` (APPROVED, no payout yet), so an item never goes
 *    into two payouts.
 * 3. Sum what was claimed. If it is not the amount the payee confirmed (`expectedCentavos`, from the
 *    page they saw), nothing is saved and they are asked to refresh.
 * 4. Refuse a sum below the minimum payout (US-35), read from the settings in the same transaction.
 */
export async function requestPayout(
  payee: Payee,
  expectedCentavos: number,
  now = new Date(),
): Promise<RequestPayoutResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const profile = await profileOf(tx, payee);
      if (!profile || profile.status !== "APPROVED") throw new Refused("NOT_ALLOWED");

      const payout = await tx.payout.create({
        data: {
          payeeType: payee.type,
          ...ownerOf(payee),
          amountCentavos: 0,
          gcashNumber: profile.gcashNumber,
          requestedAt: now,
        },
        select: { id: true },
      });
      const data = { payoutId: payout.id };
      const { count } =
        payee.type === "MERCHANT"
          ? await tx.merchantEarning.updateMany({ where: { merchantId: payee.id, ...READY }, data })
          : await tx.commission.updateMany({ where: { affiliateId: payee.id, ...READY }, data });

      const claimed = await itemTotals(tx, payee, { payoutId: payout.id });
      if (count === 0 || claimed.centavos <= 0) throw new Refused("NOTHING_APPROVED");
      if (claimed.centavos !== expectedCentavos) throw new Refused("BALANCE_CHANGED");
      const { minPayoutCentavos } = await minPayout(tx);
      if (claimed.centavos < minPayoutCentavos) throw new Refused("BELOW_MINIMUM");

      await tx.payout.update({ where: { id: payout.id }, data: { amountCentavos: claimed.centavos } });
      return { ok: true as const, payoutId: payout.id, amountCentavos: claimed.centavos, items: count };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: err.reason };
    if (isUniqueViolation(err)) return { ok: false, reason: "OPEN_REQUEST" };
    throw err;
  }
}
