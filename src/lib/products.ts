import "server-only";
import { prisma, type Product as ProductRow } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { ProductSort } from "@/server/domain/product-list";

/**
 * What the store may show (US-08, FR-CAT-01, FR-CAT-08, BR-10): active products of APPROVED
 * merchants. Products of pending, rejected or suspended merchants, and deactivated products,
 * are hidden everywhere: lists, product pages, the cart and checkout.
 */
export const visibleProduct = {
  isActive: true,
  merchant: { status: "APPROVED" },
} as const satisfies Prisma.ProductWhereInput;

/** A product with its category and its merchant's store name, for the store pages. */
export type Product = ProductRow & {
  category: { name: string; slug: string };
  merchant: { storeName: string; slug: string };
};
export type CategoryLink = { name: string; slug: string };

const withRelations = {
  category: { select: { name: true, slug: true } },
  merchant: { select: { storeName: true, slug: true } },
} as const;

function visibleIn(categorySlug?: string): Prisma.ProductWhereInput {
  return categorySlug ? { ...visibleProduct, category: { slug: categorySlug } } : visibleProduct;
}

/** Visible products, or only those in the category with this slug. */
export function listProducts(categorySlug?: string): Promise<Product[]> {
  return prisma.product.findMany({
    where: visibleIn(categorySlug),
    include: withRelations,
    orderBy: categorySlug ? { name: "asc" } : [{ category: { name: "asc" } }, { name: "asc" }],
  });
}

/** How many visible products there are, in all categories or in one (US-10). */
export function countProducts(categorySlug?: string): Promise<number> {
  return prisma.product.count({ where: visibleIn(categorySlug) });
}

/** Sort orders (US-18). Newest breaks price ties and the id breaks the rest, so pages never overlap. */
const ORDER_BY = {
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  "price-asc": [{ priceCentavos: "asc" }, { createdAt: "desc" }, { id: "desc" }],
  "price-desc": [{ priceCentavos: "desc" }, { createdAt: "desc" }, { id: "desc" }],
} as const satisfies Record<ProductSort, Prisma.ProductOrderByWithRelationInput[]>;

/** One page of visible products (US-10), newest first unless another sort is chosen (US-18). */
export function listProductPage(
  page: number,
  perPage: number,
  categorySlug?: string,
  sort: ProductSort = "newest",
): Promise<Product[]> {
  return prisma.product.findMany({
    where: visibleIn(categorySlug),
    include: withRelations,
    orderBy: [...ORDER_BY[sort]],
    skip: (page - 1) * perPage,
    take: perPage,
  });
}

/** Categories that have at least one visible product, A–Z (shop filter). */
export function listCategories(): Promise<CategoryLink[]> {
  return prisma.category.findMany({
    where: { products: { some: visibleProduct } },
    select: { name: true, slug: true },
    orderBy: { name: "asc" },
  });
}

/** Any category by slug, also one without visible products (its list is then empty). */
export async function findCategoryBySlug(slug: string): Promise<CategoryLink | undefined> {
  return (await prisma.category.findUnique({ where: { slug }, select: { name: true, slug: true } })) ?? undefined;
}

/** A visible product, or undefined (the page then shows 404). */
export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  return (await prisma.product.findFirst({ where: { slug, ...visibleProduct }, include: withRelations })) ?? undefined;
}

/** Visible products with these ids; hidden ones are left out (cart, checkout). */
export function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return prisma.product.findMany({ where: { id: { in: ids }, ...visibleProduct }, include: withRelations });
}
