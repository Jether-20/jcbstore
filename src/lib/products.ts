import "server-only";
import { prisma, type Product } from "@/lib/db";

export type { Product };

export function listProducts(category?: string): Promise<Product[]> {
  if (category) {
    return prisma.product.findMany({ where: { category }, orderBy: { name: "asc" } });
  }
  return prisma.product.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] });
}

export async function listCategories(): Promise<string[]> {
  const rows = await prisma.product.findMany({
    distinct: ["category"],
    select: { category: true },
    orderBy: { category: "asc" },
  });
  return rows.map((r) => r.category);
}

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  return (await prisma.product.findUnique({ where: { slug } })) ?? undefined;
}

export function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return prisma.product.findMany({ where: { id: { in: ids } } });
}
