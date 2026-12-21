import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { escapeLike } from "@/server/domain/product-list";

/** `/admin/products` shows 20 products per page (US-34). */
export const ADMIN_PRODUCTS_PER_PAGE = 20;
/** A longer search is cut to this many characters. */
export const MAX_PRODUCT_QUERY = 100;

/** The search box text, trimmed and cut; empty means all products. */
export function productQuery(raw: string | string[] | undefined): string {
  return (typeof raw === "string" ? raw : "").trim().slice(0, MAX_PRODUCT_QUERY);
}

/** Products whose name contains the search, ignoring case (US-34, as in US-11). */
const byName = (q: string): Prisma.ProductWhereInput =>
  // % and _ are searched as text, not as wildcards (US-34 security review).
  q ? { name: { contains: escapeLike(q), mode: "insensitive" } } : {};

export function countAdminProducts(q: string) {
  return prisma.product.count({ where: byName(q) });
}

/**
 * One page of all products of every store, by name (US-34, FR-ADM-04), with the store, category,
 * price, stock and whether it is active or deactivated by an admin. Admin only: callers check
 * requireAdmin.
 */
export function listAdminProducts(q: string, page: number) {
  return prisma.product.findMany({
    where: byName(q),
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: (page - 1) * ADMIN_PRODUCTS_PER_PAGE,
    take: ADMIN_PRODUCTS_PER_PAGE,
    select: {
      id: true,
      slug: true,
      name: true,
      priceCentavos: true,
      stock: true,
      isActive: true,
      adminDeactivatedAt: true,
      merchant: { select: { storeName: true, status: true } },
      category: { select: { name: true } },
    },
  });
}

/**
 * An admin deactivates any product (a bad listing), active or already hidden by its merchant, so
 * the merchant cannot activate it again; or activates one an admin deactivated (US-34). Guarded on
 * the state the admin saw, so a stale page changes nothing. Deactivating saves the merchant's own
 * `isActive`, and activating restores it, so a product its merchant had hidden stays hidden (US-34
 * security review). In SQL, SET reads the row as it was, so one statement saves and hides it.
 * Returns whether it changed.
 */
export async function setProductActiveByAdmin(id: string, active: boolean, now = new Date()): Promise<boolean> {
  const count = active
    ? await prisma.$executeRaw`
        UPDATE products
        SET is_active = COALESCE(active_before_admin, true), active_before_admin = NULL,
            admin_deactivated_at = NULL, updated_at = ${now}
        WHERE id = ${id}::uuid AND admin_deactivated_at IS NOT NULL`
    : await prisma.$executeRaw`
        UPDATE products
        SET active_before_admin = is_active, is_active = false, admin_deactivated_at = ${now}, updated_at = ${now}
        WHERE id = ${id}::uuid AND admin_deactivated_at IS NULL`;
  return count === 1;
}
