import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { products, type Product } from "@/db/schema";

export type { Product };

export function listProducts(category?: string): Promise<Product[]> {
  if (category) {
    return db.select().from(products).where(eq(products.category, category)).orderBy(asc(products.name));
  }
  return db.select().from(products).orderBy(asc(products.category), asc(products.name));
}

export async function listCategories(): Promise<string[]> {
  const rows = await db.selectDistinct({ category: products.category }).from(products).orderBy(asc(products.category));
  return rows.map((r) => r.category);
}

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  const [row] = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
  return row;
}

export function getProductsByIds(ids: number[]): Promise<Product[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return db.select().from(products).where(inArray(products.id, ids));
}
