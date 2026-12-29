import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";

// Direct database access for e2e setup steps the UI cannot do yet (roles, merchant and affiliate
// profiles; their forms come in later stories). Uses the same env files as `next dev`.
// Plain SQL through `pg` (already installed with @prisma/adapter-pg): the generated Prisma client
// is ESM-only and Playwright loads test files as CommonJS.
loadEnvConfig(process.cwd());

type ProfileStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";

let pool: Pool | undefined;
function db() {
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  return pool;
}

async function userId(email: string): Promise<string> {
  const { rows } = await db().query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email]);
  if (!rows[0]) throw new Error(`No user ${email}`);
  return rows[0].id;
}

export async function setRole(email: string, role: "CUSTOMER" | "ADMIN") {
  await db().query(`UPDATE "user" SET role = $2::"Role" WHERE email = $1`, [email, role]);
}

/**
 * Give the user a merchant profile with this status (store name unique per user). A rejection
 * reason is saved only for REJECTED.
 */
export async function setMerchantStatus(email: string, status: ProfileStatus, rejectionReason?: string) {
  const id = await userId(email);
  await db().query(
    `INSERT INTO merchant_profiles (id, user_id, store_name, slug, description, contact_number, gcash_number, status,
                                    rejection_reason, approved_at)
     VALUES ($1, $2::uuid, 'E2E Store ' || $2::text, 'e2e-' || $2::text, 'Created by an e2e test.', '09170000000',
             '09170000000', $3::"ProfileStatus", CASE WHEN $3::text = 'REJECTED' THEN $4 END,
             CASE WHEN $3::text = 'APPROVED' THEN now() END)
     ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status, rejection_reason = EXCLUDED.rejection_reason,
       approved_at = EXCLUDED.approved_at, updated_at = now()`,
    [randomUUID(), id, status, rejectionReason ?? null],
  );
}

export async function setAffiliateStatus(email: string, status: ProfileStatus) {
  const id = await userId(email);
  await db().query(
    `INSERT INTO affiliate_profiles (id, user_id, promotion_note, gcash_number, status, approved_at)
     VALUES ($1, $2::uuid, 'Created by an e2e test.', '09170000000', $3::"ProfileStatus", CASE WHEN $3::text = 'APPROVED' THEN now() END)
     ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status, approved_at = EXCLUDED.approved_at, updated_at = now()`,
    [randomUUID(), id, status],
  );
}

/** Set an affiliate's GCash number, e.g. to the buyer's phone so the commission is flagged (TS-12b). */
export async function setAffiliateGcash(email: string, gcashNumber: string) {
  await db().query(`UPDATE affiliate_profiles SET gcash_number = $2 WHERE user_id = $1`, [
    await userId(email),
    gcashNumber,
  ]);
}

/** Remove categories an e2e test created (by slug prefix). Only categories without products can go. */
export async function deleteCategories(slugPrefix: string) {
  await db().query(
    `DELETE FROM categories c WHERE c.slug LIKE $1 || '%' AND NOT EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.id)`,
    [slugPrefix],
  );
}

/** A category for a test (US-08). Returns its id. */
export async function createCategory(name: string, slug: string): Promise<string> {
  const { rows } = await db().query<{ id: string }>(
    `INSERT INTO categories (id, name, slug, updated_at) VALUES ($1, $2, $3, now()) RETURNING id`,
    [randomUUID(), name, slug],
  );
  return rows[0].id;
}

/** A product owned by this user's merchant profile, made directly in the database (US-08). */
export async function createProduct(
  email: string,
  product: {
    name: string;
    slug: string;
    categoryId: string;
    priceCentavos?: number;
    stock?: number;
    description?: string;
  },
): Promise<string> {
  const id = randomUUID();
  await db().query(
    `INSERT INTO products (id, merchant_id, slug, name, description, category_id, price_centavos, stock,
                           commission_rate_bps, image_urls)
     SELECT $1, m.id, $3, $4, $8, $5::uuid, $6, $7, 1000,
            ARRAY['/images/products/sweet-crumbs-bakery/ube-cheesecake.webp']
     FROM merchant_profiles m JOIN "user" u ON u.id = m.user_id WHERE u.email = $2`,
    [
      id,
      email,
      product.slug,
      product.name,
      product.categoryId,
      product.priceCentavos ?? 95000,
      product.stock ?? 10,
      product.description ?? "Created by an e2e test for US-08.",
    ],
  );
  return id;
}

/**
 * Deletes a run's products: by their own slug, or by the slug of their category (a product made in
 * the UI gets its slug from its name, so it does not start with the run tag). Ordered ones stay.
 */
export async function deleteProducts(slugPrefix: string) {
  await db().query(
    `DELETE FROM products p
     WHERE (p.slug LIKE $1 || '%' OR p.category_id IN (SELECT id FROM categories WHERE slug LIKE $1 || '%'))
       AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id)`,
    [slugPrefix],
  );
}

/** An order with its merchant orders and items (US-14), or undefined. */
export async function findOrder(orderNumber: string) {
  const { rows } = await db().query<{
    status: string;
    total_centavos: number;
    shipping_phone: string;
    merchant_order_status: string;
    subtotal_centavos: number;
    items: number;
  }>(
    `SELECT o.status, o.total_centavos, o.shipping_phone, mo.status AS merchant_order_status, mo.subtotal_centavos,
            (SELECT count(*)::int FROM order_items oi WHERE oi.merchant_order_id = mo.id) AS items
     FROM orders o JOIN merchant_orders mo ON mo.order_id = o.id
     WHERE o.order_number = $1 ORDER BY mo.subtotal_centavos`,
    [orderNumber],
  );
  return rows.length ? rows : undefined;
}

/** Hide products an e2e test created (by slug prefix); products with orders cannot be deleted. */
export async function deactivateProducts(slugPrefix: string) {
  await db().query(`UPDATE products SET is_active = false WHERE slug LIKE $1 || '%'`, [slugPrefix]);
}

export async function deactivateProduct(id: string) {
  await db().query(`UPDATE products SET is_active = false WHERE id = $1`, [id]);
}

export async function productStock(id: string): Promise<number> {
  const { rows } = await db().query<{ stock: number }>(`SELECT stock FROM products WHERE id = $1`, [id]);
  return rows[0].stock;
}

/** What the payment webhook changed on an order (US-16). */
export async function paymentState(orderNumber: string) {
  const { rows } = await db().query<{
    status: string;
    paid: boolean;
    cancelled: boolean;
    checkout_id: string;
    merchant_order_status: string;
    platform_fee_bps: number | null;
    commission_rate_bps: number | null;
    platform_fee_centavos: number | null;
    commission_centavos: number | null;
    merchant_earning_centavos: number | null;
  }>(
    `SELECT o.status, o.paid_at IS NOT NULL AS paid, o.cancelled_at IS NOT NULL AS cancelled,
            o.paymongo_checkout_id AS checkout_id, mo.status AS merchant_order_status,
            oi.platform_fee_bps, oi.commission_rate_bps, oi.platform_fee_centavos, oi.commission_centavos,
            oi.merchant_earning_centavos
     FROM orders o JOIN merchant_orders mo ON mo.order_id = o.id JOIN order_items oi ON oi.merchant_order_id = mo.id
     WHERE o.order_number = $1`,
    [orderNumber],
  );
  return rows;
}

/** Give an e2e affiliate a referral code (US-21 does this on approval). */
export async function setAffiliateCode(email: string, code: string) {
  const id = await userId(email);
  await db().query(`UPDATE affiliate_profiles SET code = $2 WHERE user_id = $1::uuid`, [id, code]);
}

/** An order's referring affiliate code and its merchant earnings and commissions (US-24). */
export async function orderMoney(orderNumber: string) {
  const { rows } = await db().query<{ affiliate_code: string | null; earnings: number[]; commissions: number[] }>(
    `SELECT a.code AS affiliate_code,
            COALESCE(array_agg(e.amount_centavos ORDER BY e.id) FILTER (WHERE e.id IS NOT NULL), '{}') AS earnings,
            COALESCE(array_agg(c.amount_centavos ORDER BY c.id) FILTER (WHERE c.id IS NOT NULL), '{}') AS commissions
     FROM orders o
     LEFT JOIN affiliate_profiles a ON a.id = o.affiliate_id
     JOIN merchant_orders mo ON mo.order_id = o.id
     LEFT JOIN merchant_earnings e ON e.merchant_order_id = mo.id AND e.status = 'PENDING'
     LEFT JOIN commissions c ON c.merchant_order_id = mo.id AND c.status = 'PENDING'
     WHERE o.order_number = $1
     GROUP BY a.code`,
    [orderNumber],
  );
  return rows[0];
}

/** Pretend an order was placed `hours` ago (TS-12b: unpaid orders are cancelled after 24 hours). */
export async function backdateOrder(orderNumber: string, hours: number) {
  await db().query(
    `UPDATE orders SET created_at = now() - make_interval(hours => $2) WHERE order_number = $1 AND status = 'PENDING'`,
    [orderNumber, hours],
  );
}

/** Store a paid event of this checkout that failed to process, or remove it again (TS-12b). */
export async function setFailedPaidEvent(checkoutId: string, present: boolean) {
  const id = `evt_e2e_${checkoutId}`;
  if (!present) {
    await db().query(`DELETE FROM webhook_events WHERE id = $1`, [id]);
    return;
  }
  const payload = { id, type: "payment.paid", data: { checkoutId, amountCentavos: 100, currency: "PHP" } };
  await db().query(
    `INSERT INTO webhook_events (id, type, payload, status, error)
     VALUES ($1, 'payment.paid', $2, 'FAILED', 'Processing failed')`,
    [id, JSON.stringify(payload)],
  );
}

/** Save the return of an order's open payments, as another admin would (TS-12b). */
export async function returnUnappliedPayments(orderNumber: string, reference: string) {
  await db().query(
    `UPDATE unapplied_payments SET refunded_at = now(), refund_reference = $2
     WHERE refunded_at IS NULL AND order_id = (SELECT id FROM orders WHERE order_number = $1)`,
    [orderNumber, reference],
  );
}

/** Pretend an order's merchant orders were shipped `hours` ago (US-27: delivered needs 24 hours). */
export async function backdateShipped(orderNumber: string, hours: number) {
  await db().query(
    `UPDATE merchant_orders SET shipped_at = now() - make_interval(hours => $2)
     WHERE order_id = (SELECT id FROM orders WHERE order_number = $1) AND status = 'SHIPPED'`,
    [orderNumber, hours],
  );
}

/**
 * Pretend an order's delivered merchant orders were delivered `days` ago and shipped
 * `shippedHoursBefore` hours before that (US-29: the return window and the fast-delivery flag).
 */
export async function backdateDelivered(orderNumber: string, days: number, shippedHoursBefore: number) {
  await db().query(
    `UPDATE merchant_orders
     SET delivered_at = now() - make_interval(days => $2),
         shipped_at = now() - make_interval(days => $2) - make_interval(hours => $3)
     WHERE order_id = (SELECT id FROM orders WHERE order_number = $1) AND status = 'DELIVERED'`,
    [orderNumber, days, shippedHoursBefore],
  );
}

/** Statuses of an order's merchant earnings and commissions, and whether each has an approval date (US-29). */
export async function earningStatuses(orderNumber: string) {
  const { rows } = await db().query<{ kind: string; status: string; approved: boolean }>(
    `SELECT 'EARNING' AS kind, e.status, e.approved_at IS NOT NULL AS approved
     FROM merchant_earnings e JOIN merchant_orders mo ON mo.id = e.merchant_order_id
     JOIN orders o ON o.id = mo.order_id WHERE o.order_number = $1
     UNION ALL
     SELECT 'COMMISSION', c.status, c.approved_at IS NOT NULL
     FROM commissions c JOIN merchant_orders mo ON mo.id = c.merchant_order_id
     JOIN orders o ON o.id = mo.order_id WHERE o.order_number = $1
     ORDER BY 1`,
    [orderNumber],
  );
  return rows;
}

/**
 * Mark an order's merchant orders delivered `days` ago, shipped `shippedHoursBefore` hours before
 * that (US-30 setup: skips the ship and deliver clicks that payment.spec.ts already covers).
 */
export async function markDelivered(orderNumber: string, days: number, shippedHoursBefore: number) {
  await db().query(
    `UPDATE merchant_orders
     SET status = 'DELIVERED', delivered_at = now() - make_interval(days => $2),
         shipped_at = now() - make_interval(days => $2) - make_interval(hours => $3)
     WHERE order_id = (SELECT id FROM orders WHERE order_number = $1) AND status = 'TO_SHIP'`,
    [orderNumber, days, shippedHoursBefore],
  );
}

/**
 * Refund an order directly (US-28 setup: the admin's refund is covered in refund.spec.ts): the
 * order and its merchant orders `REFUNDED`, unpaid earnings and commissions `REVERSED`.
 */
export async function refundInDb(orderNumber: string) {
  const { rows } = await db().query<{ id: string }>(
    `UPDATE orders SET status = 'REFUNDED', refunded_at = now() WHERE order_number = $1 RETURNING id`,
    [orderNumber],
  );
  if (!rows[0]) throw new Error(`refundInDb: no order ${orderNumber}`);
  const orderId = rows[0].id;
  await db().query(`UPDATE merchant_orders SET status = 'REFUNDED' WHERE order_id = $1`, [orderId]);
  for (const table of ["merchant_earnings", "commissions"]) {
    await db().query(
      `UPDATE ${table} SET status = 'REVERSED'
       WHERE status <> 'PAID' AND merchant_order_id IN (SELECT id FROM merchant_orders WHERE order_id = $1)`,
      [orderId],
    );
  }
}

/** Whether an order has its refund date (US-32). */
export async function isRefundDated(orderNumber: string): Promise<boolean> {
  const { rows } = await db().query<{ dated: boolean }>(
    `SELECT refunded_at IS NOT NULL AS dated FROM orders WHERE order_number = $1`,
    [orderNumber],
  );
  return rows[0].dated;
}

/** Each of an order's earnings and commissions with the payout it went into, if any (US-30). */
export async function payoutsOf(orderNumber: string) {
  const { rows } = await db().query<{
    kind: string;
    status: string;
    payout_status: string | null;
    payout_amount: number | null;
  }>(
    `SELECT 'EARNING' AS kind, e.status, p.status AS payout_status, p.amount_centavos AS payout_amount
     FROM merchant_earnings e JOIN merchant_orders mo ON mo.id = e.merchant_order_id
     JOIN orders o ON o.id = mo.order_id LEFT JOIN payouts p ON p.id = e.payout_id
     WHERE o.order_number = $1
     UNION ALL
     SELECT 'COMMISSION', c.status, p.status, p.amount_centavos
     FROM commissions c JOIN merchant_orders mo ON mo.id = c.merchant_order_id
     JOIN orders o ON o.id = mo.order_id LEFT JOIN payouts p ON p.id = c.payout_id
     WHERE o.order_number = $1
     ORDER BY 1`,
    [orderNumber],
  );
  return rows;
}

/** The store name setMerchantStatus gave this user (US-31: the admin payouts list shows it). */
export async function storeName(email: string): Promise<string> {
  const { rows } = await db().query<{ store_name: string }>(
    `SELECT m.store_name FROM merchant_profiles m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1`,
    [email],
  );
  return rows[0].store_name;
}

/** The store slug of a merchant (US-37). */
export async function storeSlug(email: string): Promise<string> {
  const { rows } = await db().query<{ slug: string }>(
    `SELECT m.slug FROM merchant_profiles m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1`,
    [email],
  );
  return rows[0].slug;
}

/** An open (REQUESTED) payout of a merchant with the profile's GCash number now (US-38). */
export async function createOpenMerchantPayout(email: string): Promise<string> {
  const id = randomUUID();
  await db().query(
    `INSERT INTO payouts (id, payee_type, merchant_id, amount_centavos, gcash_number)
     SELECT $1, 'MERCHANT', m.id, 50000, m.gcash_number
     FROM merchant_profiles m JOIN "user" u ON u.id = m.user_id WHERE u.email = $2`,
    [id, email],
  );
  return id;
}

export async function payoutGcash(id: string): Promise<string> {
  const { rows } = await db().query<{ gcash_number: string }>(`SELECT gcash_number FROM payouts WHERE id = $1`, [id]);
  return rows[0].gcash_number;
}

/** The editable store profile of a merchant (US-38). */
export async function storeProfileOf(email: string) {
  const { rows } = await db().query<{
    store_name: string;
    slug: string;
    description: string;
    contact_number: string;
    gcash_number: string;
  }>(
    `SELECT m.store_name, m.slug, m.description, m.contact_number, m.gcash_number
     FROM merchant_profiles m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1`,
    [email],
  );
  return rows[0];
}

/** Stored payment events for a checkout (US-16). */
export async function webhookEvents(checkoutId: string) {
  const { rows } = await db().query<{ id: string; type: string; status: string }>(
    `SELECT id, type, status FROM webhook_events WHERE payload->'data'->>'checkoutId' = $1 ORDER BY received_at`,
    [checkoutId],
  );
  return rows;
}

/** Close the pool. Spec files share one pool per worker, so the next call opens a new one. */
export async function disconnect() {
  const current = pool;
  pool = undefined;
  await current?.end();
}

/**
 * The admin dashboard totals computed in SQL (US-36), to check the page against: sales, fees and
 * paid orders from `PAID` orders only, approved members, approved unpaid money, open payouts.
 */
export async function adminTotals() {
  const { rows } = await db().query<Record<string, string>>(
    `SELECT
       (SELECT COALESCE(SUM(total_centavos), 0) FROM orders WHERE status = 'PAID') AS sales,
       (SELECT COUNT(*) FROM orders WHERE status = 'PAID') AS paid_orders,
       (SELECT COALESCE(SUM(i.platform_fee_centavos), 0) FROM order_items i
          JOIN merchant_orders mo ON mo.id = i.merchant_order_id
          JOIN orders o ON o.id = mo.order_id WHERE o.status = 'PAID') AS fees,
       (SELECT COUNT(*) FROM merchant_profiles WHERE status = 'APPROVED') AS merchants,
       (SELECT COUNT(*) FROM affiliate_profiles WHERE status = 'APPROVED') AS affiliates,
       (SELECT COALESCE(SUM(amount_centavos), 0) FROM merchant_earnings WHERE status = 'APPROVED')
         + (SELECT COALESCE(SUM(amount_centavos), 0) FROM commissions WHERE status = 'APPROVED') AS owed,
       (SELECT COUNT(*) FROM payouts WHERE status = 'REQUESTED') AS open_payouts`,
  );
  const r = rows[0];
  return {
    sales: Number(r.sales),
    paidOrders: Number(r.paid_orders),
    fees: Number(r.fees),
    merchants: Number(r.merchants),
    affiliates: Number(r.affiliates),
    owed: Number(r.owed),
    openPayouts: Number(r.open_payouts),
  };
}

/** US-41: the payments recorded for an order that could not be applied, oldest first. */
export async function unappliedPayments(orderNumber: string) {
  const { rows } = await db().query<{ reason: string; amount_centavos: number; refunded: boolean }>(
    `SELECT p.reason::text AS reason, p.amount_centavos, p.refunded_at IS NOT NULL AS refunded
     FROM unapplied_payments p JOIN orders o ON o.id = p.order_id
     WHERE o.order_number = $1 ORDER BY p.received_at, p.id`,
    [orderNumber],
  );
  return rows;
}
