import "server-only";
import { getDb } from "./db";

export type Product = {
  id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  emoji: string;
  hue: number;
  price_cents: number;
  commission_bps: number;
  stock: number;
};

export function listProducts(category?: string): Product[] {
  const db = getDb();
  if (category) {
    return db.prepare("SELECT * FROM products WHERE category = ? ORDER BY name").all(category) as Product[];
  }
  return db.prepare("SELECT * FROM products ORDER BY category, name").all() as Product[];
}

export function listCategories(): string[] {
  return (getDb().prepare("SELECT DISTINCT category FROM products ORDER BY category").all() as { category: string }[]).map(
    (r) => r.category,
  );
}

export function getProductBySlug(slug: string): Product | undefined {
  return getDb().prepare("SELECT * FROM products WHERE slug = ?").get(slug) as Product | undefined;
}

export function getProductsByIds(ids: number[]): Product[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  return getDb().prepare(`SELECT * FROM products WHERE id IN (${placeholders})`).all(...ids) as Product[];
}
