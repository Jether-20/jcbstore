import "server-only";
import { prisma, type Product as ProductRow } from "@/lib/db";

/** A product with its category's name and slug (US-05: categories are their own table). */
export type Product = ProductRow & { category: { name: string; slug: string } };
export type CategoryLink = { name: string; slug: string };

const withCategory = { category: { select: { name: true, slug: true } } } as const;

/** All products, or only those in the category with this slug. */
export function listProducts(categorySlug?: string): Promise<Product[]> {
  if (categorySlug) {
    return prisma.product.findMany({
      where: { category: { slug: categorySlug } },
      include: withCategory,
      orderBy: { name: "asc" },
    });
  }
  return prisma.product.findMany({
    include: withCategory,
    orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
  });
}

/** Categories that have at least one product, A–Z (shop filter). */
export function listCategories(): Promise<CategoryLink[]> {
  return prisma.category.findMany({
    where: { products: { some: {} } },
    select: { name: true, slug: true },
    orderBy: { name: "asc" },
  });
}

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  return (await prisma.product.findUnique({ where: { slug }, include: withCategory })) ?? undefined;
}

export function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return prisma.product.findMany({ where: { id: { in: ids } }, include: withCategory });
}
