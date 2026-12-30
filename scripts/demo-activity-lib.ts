/**
 * Plays the demo activity (TS-13, docs/seed-data.md section 6) through the services the site uses:
 * referral clicks, checkout, the signed payment event, fulfillment, approval and payouts. No amount,
 * split or status is written here, so every number follows the business rules. Only the accounts and
 * the two affiliate profiles are created directly, like the seed's merchants.
 *
 * Every step has a fixed date counted from MARIA01's approval, which the first run saves. A later run
 * finds each order, click and payout by that date and does only what is missing: it adds no
 * duplicates, and it finishes a run that stopped halfway.
 */
import { prisma } from "@/lib/db";
import { getProductsByIds } from "@/lib/products";
import { buildCart } from "@/server/domain/cart";
import { checkoutProblem, orderDraft } from "@/server/domain/checkout";
import { philippineDayStart } from "@/server/domain/referral";
import type { PaymentEvent } from "@/server/payments/events";
import { getPaymentProvider } from "@/server/payments/provider";
import { signPayload } from "@/server/payments/signature";
import { markPayoutPaid } from "@/server/services/admin-payouts";
import { approveItems } from "@/server/services/earnings";
import { advanceMerchantOrder } from "@/server/services/merchant-orders";
import { createPendingOrder } from "@/server/services/orders";
import { handlePaymentWebhook, webhookSecret } from "@/server/services/payment-webhook";
import { startPayment } from "@/server/services/payments";
import { getPayoutOverview, requestPayout, type Payee } from "@/server/services/payouts";
import {
  ipHash,
  recordReferralClick,
  referringAffiliateId,
  signRefCookie,
  visitorHash,
} from "@/server/services/referrals";
import {
  ACTIVITY_ACCOUNTS,
  AFFILIATE_CODE,
  AFFILIATE_PROFILE,
  APPLICANT_PROFILE,
  CLICKS,
  ORDERS,
  PAYOUTS,
  SHIPPING,
  type DemoOrder,
} from "./demo-activity-data";
import { MERCHANTS } from "./seed-data";
import { newReport, seedOwner, type SeedReport } from "./seed-lib";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** MARIA01 is approved at 9:00 on day 0, 31 days before the first run. */
const APPROVAL_HOUR = 9;
const FIRST_DAY_AGO = 31;
/** Fewer than the 5 connections of the pool (src/lib/db.ts). */
const CLICKS_AT_ONCE = 4;

/** The activity cannot start: something it needs is missing or belongs to someone else. */
export class CannotSeedActivity extends Error {}

/** Philippine midnight of day 0 for a first run at `now`. */
export const dayZero = (now: Date) => new Date(philippineDayStart(now).getTime() - FIRST_DAY_AGO * DAY_MS);

/** The moment of a day and hour of the activity. */
export const at = (zero: Date, { day, hour, minute = 0 }: { day: number; hour: number; minute?: number }) =>
  new Date(zero.getTime() + day * DAY_MS + hour * HOUR_MS + minute * MINUTE_MS);

const daysAfter = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

async function account(who: keyof typeof ACTIVITY_ACCOUNTS, password: string, report: SeedReport) {
  const id = await seedOwner(ACTIVITY_ACCOUNTS[who], password, report);
  if (!id) throw new CannotSeedActivity(`${report.skipped.at(-1)}.`);
  return id;
}

/** MARIA01 and day 0. A profile this seed did not make is refused, never changed. */
async function seedAffiliate(userId: string, now: Date, report: SeedReport): Promise<{ id: string; zero: Date }> {
  const found = await prisma.affiliateProfile.findUnique({
    where: { userId },
    select: { id: true, code: true, status: true, approvedAt: true },
  });
  if (found) {
    const zero = found.approvedAt && new Date(found.approvedAt.getTime() - APPROVAL_HOUR * HOUR_MS);
    const ours =
      zero !== null &&
      zero.getTime() === philippineDayStart(zero).getTime() &&
      zero <= dayZero(now) &&
      found.code === AFFILIATE_CODE;
    if (!ours || found.status !== "APPROVED") {
      throw new CannotSeedActivity(
        `${ACTIVITY_ACCOUNTS.affiliate.email} has an affiliate profile that is not the approved ${AFFILIATE_CODE} of this seed.`,
      );
    }
    report.existing.push(`affiliate ${AFFILIATE_CODE}`);
    return { id: found.id, zero };
  }

  if (await prisma.affiliateProfile.findUnique({ where: { code: AFFILIATE_CODE }, select: { id: true } })) {
    throw new CannotSeedActivity(`The code ${AFFILIATE_CODE} is used by another affiliate.`);
  }
  const zero = dayZero(now);
  const approvedAt = at(zero, { day: 0, hour: APPROVAL_HOUR });
  const { id } = await prisma.affiliateProfile.create({
    data: {
      userId,
      ...AFFILIATE_PROFILE,
      code: AFFILIATE_CODE,
      status: "APPROVED",
      createdAt: daysAfter(approvedAt, -1),
      approvedAt,
    },
    select: { id: true },
  });
  report.created.push(`affiliate ${AFFILIATE_CODE} (APPROVED)`);
  return { id, zero };
}

/** The pending application, for the admin demo. An existing profile is kept as it is. */
async function seedApplicant(userId: string, report: SeedReport) {
  const label = `affiliate application of ${ACTIVITY_ACCOUNTS.applicant.firstName}`;
  if (await prisma.affiliateProfile.findUnique({ where: { userId }, select: { id: true } })) {
    return void report.existing.push(label);
  }
  await prisma.affiliateProfile.create({ data: { userId, ...APPLICANT_PROFILE, status: "PENDING" } });
  report.created.push(`${label} (PENDING)`);
}

async function seedClicks(affiliateId: string, zero: Date, report: SeedReport) {
  const saved = await prisma.referralClick.findMany({ where: { affiliateId }, select: { createdAt: true } });
  const times = new Set(saved.map((c) => c.createdAt.getTime()));
  const missing = CLICKS.filter((c) => !times.has(at(zero, c).getTime()));
  let recorded = 0;
  for (let i = 0; i < missing.length; i += CLICKS_AT_ONCE) {
    const results = await Promise.all(
      missing.slice(i, i + CLICKS_AT_ONCE).map((click) =>
        recordReferralClick({
          code: AFFILIATE_CODE,
          visitor: visitorHash(click.ip, "jcbstore demo visitor"),
          ip: ipHash(click.ip),
          path: click.path,
          now: at(zero, click),
        }),
      ),
    );
    recorded += results.filter((r) => r.valid && r.recorded).length;
  }
  if (recorded > 0) report.created.push(`${recorded} referral clicks`);
  if (missing.length < CLICKS.length) report.existing.push(`${CLICKS.length - missing.length} referral clicks`);
  if (recorded < missing.length) {
    report.skipped.push(`${missing.length - recorded} referral clicks were not recorded; run again to add them`);
  }
}

/** Slug → id of the seed merchants' products. A slug used by any other store is left out. */
async function demoProductIds(): Promise<Map<string, string>> {
  const slugs = [...new Set(ORDERS.flatMap((o) => o.items.map(([slug]) => slug)))];
  const products = await prisma.product.findMany({
    where: { slug: { in: slugs }, merchant: { user: { email: { in: MERCHANTS.map((m) => m.owner.email) } } } },
    select: { id: true, slug: true },
  });
  const missing = slugs.filter((slug) => !products.some((p) => p.slug === slug));
  if (missing.length > 0) {
    throw new CannotSeedActivity(`Products not found: ${missing.join(", ")}. Run the store seed first (db:seed).`);
  }
  return new Map(products.map((p) => [p.slug, p.id]));
}

const findOrder = (customerId: string, placedAt: Date) =>
  prisma.order.findFirst({
    where: { customerId, createdAt: placedAt },
    select: {
      id: true,
      orderNumber: true,
      totalCentavos: true,
      status: true,
      paymongoCheckoutId: true,
      merchantOrders: {
        select: {
          id: true,
          merchantId: true,
          status: true,
          earning: { select: { id: true, status: true, amountCentavos: true, payoutId: true } },
          commission: { select: { id: true, status: true, amountCentavos: true, payoutId: true } },
        },
      },
    },
  });
type SavedOrder = NonNullable<Awaited<ReturnType<typeof findOrder>>>;

/** Checkout, as placeOrderAction does it. False when the products cannot be bought now. */
async function placeOrder(
  plan: DemoOrder,
  placedAt: Date,
  customerId: string,
  productIds: Map<string, string>,
  report: SeedReport,
): Promise<boolean> {
  const lines = plan.items.map(([slug, qty]) => ({ productId: productIds.get(slug)!, qty }));
  const cart = buildCart(lines, await getProductsByIds(lines.map((l) => l.productId)));
  const short = cart.missing > 0 || cart.groups.some((g) => g.items.some((i) => i.lowered));
  if (short || checkoutProblem(cart, null)) {
    const names = plan.items.map(([slug]) => slug).join(", ");
    report.skipped.push(`order of day ${plan.day}: not on sale or not enough stock (${names})`);
    return false;
  }
  // The buyer clicked the link 10 minutes before.
  const cookie = plan.referred && signRefCookie(AFFILIATE_CODE, new Date(placedAt.getTime() - 10 * MINUTE_MS));
  const affiliateId = await referringAffiliateId(cookie || undefined, customerId, placedAt);
  await createPendingOrder(customerId, SHIPPING, orderDraft(cart), affiliateId, placedAt);
  return true;
}

/** The signed "payment paid" event, as the simulated GCash page sends it. */
async function pay(order: SavedOrder, paidAt: Date) {
  if (!order.paymongoCheckoutId) await startPayment(order);
  const { paymongoCheckoutId } = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    select: { paymongoCheckoutId: true },
  });
  const event: PaymentEvent = {
    id: `evt_${paymongoCheckoutId}_paid`,
    type: "payment.paid",
    data: { checkoutId: paymongoCheckoutId!, amountCentavos: order.totalCentavos, currency: "PHP" },
    createdAt: paidAt.toISOString(),
  };
  const body = JSON.stringify(event);
  const { result } = await handlePaymentWebhook(body, signPayload(body, webhookSecret(), paidAt), paidAt);
  if (result !== "processed") throw new Error(`Payment of ${order.orderNumber} was ${result}. Check /admin/orders.`);
}

/** Places, pays, ships and delivers one order, as far as its plan goes. */
async function seedOrder(
  plan: DemoOrder,
  placedAt: Date,
  customerId: string,
  productIds: Map<string, string>,
  report: SeedReport,
) {
  let order = await findOrder(customerId, placedAt);
  const isNew = !order;
  if (!order) {
    if (!(await placeOrder(plan, placedAt, customerId, productIds, report))) return;
    order = (await findOrder(customerId, placedAt))!;
  }
  if (order.status === "PENDING") {
    await pay(order, new Date(placedAt.getTime() + 2 * MINUTE_MS));
    order = (await findOrder(customerId, placedAt))!;
  }
  (isNew ? report.created : report.existing).push(`order ${order.orderNumber}`);

  for (const { id, merchantId, status } of order.merchantOrders) {
    let current: string | null = status;
    if (current === "TO_SHIP" && plan.shipped) {
      current = await advanceMerchantOrder(merchantId, id, current, daysAfter(placedAt, plan.shipped));
    }
    if (current === "SHIPPED" && plan.delivered) {
      await advanceMerchantOrder(merchantId, id, current, daysAfter(placedAt, plan.delivered));
    }
  }
}

/** Approves what is still pending of one order, on its planned day. */
async function approveOrder(plan: DemoOrder, placedAt: Date, customerId: string, report: SeedReport) {
  if (!plan.approved) return;
  const order = await findOrder(customerId, placedAt);
  if (order?.status !== "PAID") return;
  const pendingIds = (kind: "earning" | "commission") =>
    order.merchantOrders.flatMap((mo) => (mo[kind]?.status === "PENDING" ? [mo[kind].id] : []));
  const ids = { earningIds: pendingIds("earning"), commissionIds: pendingIds("commission") };
  const wanted = ids.earningIds.length + ids.commissionIds.length;
  if (wanted === 0) return;
  const { earnings, commissions } = await approveItems(ids, daysAfter(placedAt, plan.approved));
  if (earnings + commissions > 0) {
    report.created.push(`approval of ${earnings + commissions} amounts of ${order.orderNumber}`);
  }
  if (earnings + commissions < wanted) {
    report.skipped.push(`${order.orderNumber}: ${wanted - earnings - commissions} amounts could not be approved`);
  }
}

/** One paid payout. Skipped when the payee's balance holds anything but the demo orders' amounts. */
async function seedPayout(payee: Payee, reference: string, zero: Date, customerId: string, report: SeedReport) {
  const requestedAt = at(zero, PAYOUTS.requested);
  const owner = payee.type === "MERCHANT" ? { merchantId: payee.id } : { affiliateId: payee.id };
  const found = await prisma.payout.findFirst({ where: { ...owner, requestedAt }, select: { id: true, status: true } });
  if (found && found.status !== "REQUESTED") return void report.existing.push(`payout ${reference}`);

  let payoutId = found?.id;
  if (!payoutId) {
    let expected = 0;
    for (const plan of ORDERS.filter((o) => o.inPayout)) {
      const order = await findOrder(customerId, at(zero, plan));
      for (const mo of order?.merchantOrders ?? []) {
        const item = payee.type === "AFFILIATE" ? mo.commission : mo.merchantId === payee.id ? mo.earning : null;
        if (item?.status === "APPROVED" && !item.payoutId) expected += item.amountCentavos;
      }
    }
    const { balance, hasOpenRequest } = await getPayoutOverview(payee);
    if (hasOpenRequest || balance.centavos !== expected) {
      report.skipped.push(`payout ${reference}: the payee has other approved amounts or an open request`);
      return;
    }
    const requested = await requestPayout(payee, expected, requestedAt);
    if (!requested.ok) return void report.skipped.push(`payout ${reference}: ${requested.reason}`);
    payoutId = requested.payoutId;
  }

  const paid = await markPayoutPaid(payoutId, reference, at(zero, PAYOUTS.paid));
  if (paid.ok) report.created.push(`payout ${reference} (PAID)`);
  else report.skipped.push(`payout ${reference}: ${paid.reason}`);
}

/** The whole demo activity. */
export async function runDemoActivity(password: string, now = new Date()): Promise<SeedReport> {
  const report = newReport();
  // Checked first, so a wrong setup stops before anything is written.
  if (getPaymentProvider().name !== "simulated") {
    throw new CannotSeedActivity("The demo activity pays with simulated GCash only (PAYMENT_PROVIDER).");
  }
  webhookSecret();
  visitorHash(null, null);
  const productIds = await demoProductIds();
  const merchant = await prisma.merchantProfile.findUniqueOrThrow({
    where: { slug: PAYOUTS.merchantSlug },
    select: { id: true },
  });

  const customerId = await account("customer", password, report);
  const affiliate = await seedAffiliate(await account("affiliate", password, report), now, report);
  await seedApplicant(await account("applicant", password, report), report);

  await seedClicks(affiliate.id, affiliate.zero, report);
  for (const plan of ORDERS) await seedOrder(plan, at(affiliate.zero, plan), customerId, productIds, report);

  // A payout takes the whole approved balance, so the later orders are approved after the payouts.
  const approve = async (plans: DemoOrder[]) => {
    for (const plan of plans) await approveOrder(plan, at(affiliate.zero, plan), customerId, report);
  };
  await approve(ORDERS.filter((o) => o.inPayout));
  const payout = (payee: Payee, reference: string) => seedPayout(payee, reference, affiliate.zero, customerId, report);
  await payout({ type: "MERCHANT", id: merchant.id }, PAYOUTS.merchantReference);
  await payout({ type: "AFFILIATE", id: affiliate.id }, PAYOUTS.affiliateReference);
  await approve(ORDERS.filter((o) => !o.inPayout));
  return report;
}
