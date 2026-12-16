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
  product: { name: string; slug: string; categoryId: string; priceCentavos?: number; stock?: number },
): Promise<string> {
  const id = randomUUID();
  await db().query(
    `INSERT INTO products (id, merchant_id, slug, name, description, category_id, price_centavos, stock,
                           commission_rate_bps, image_urls)
     SELECT $1, m.id, $3, $4, 'Created by an e2e test for US-08.', $5::uuid, $6, $7, 1000,
            ARRAY['/images/products/sweet-crumbs-bakery/ube-cheesecake.webp']
     FROM merchant_profiles m JOIN "user" u ON u.id = m.user_id WHERE u.email = $2`,
    [id, email, product.slug, product.name, product.categoryId, product.priceCentavos ?? 95000, product.stock ?? 10],
  );
  return id;
}

/** Remove products an e2e test created (by slug prefix), unless an order points at them. */
export async function deleteProducts(slugPrefix: string) {
  await db().query(
    `DELETE FROM products p WHERE p.slug LIKE $1 || '%' AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id)`,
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

/** Close the pool. Spec files share one pool per worker, so the next call opens a new one. */
export async function disconnect() {
  const current = pool;
  pool = undefined;
  await current?.end();
}
