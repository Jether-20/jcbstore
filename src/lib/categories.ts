import "server-only";
import { prisma } from "@/lib/db";

export type CategoryRow = { id: string; name: string; slug: string; productCount: number };

/** All categories A–Z with how many products each has (admin list, US-05). */
export async function listCategoriesWithCounts(): Promise<CategoryRow[]> {
  const rows = await prisma.category.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, slug: true, _count: { select: { products: true } } },
  });
  return rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products }));
}
