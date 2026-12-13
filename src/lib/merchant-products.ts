import "server-only";
import { prisma } from "@/lib/db";

// Merchant-side product reads (US-08). Every query is scoped to one merchant id, which callers take
// from requireMerchant(), never from the request.

export type ProductFilter = "all" | "active" | "inactive";
export const PRODUCT_FILTERS: ProductFilter[] = ["all", "active", "inactive"];

const activeWhere = (filter: ProductFilter) =>
  filter === "active" ? { isActive: true } : filter === "inactive" ? { isActive: false } : {};

export function listMerchantProducts(merchantId: string, filter: ProductFilter) {
  return prisma.product.findMany({
    where: { merchantId, ...activeWhere(filter) },
    include: { category: { select: { name: true } } },
    orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
  });
}

export async function countMerchantProducts(merchantId: string): Promise<Record<ProductFilter, number>> {
  const rows = await prisma.product.groupBy({ by: ["isActive"], where: { merchantId }, _count: true });
  const active = rows.find((r) => r.isActive)?._count ?? 0;
  const inactive = rows.find((r) => !r.isActive)?._count ?? 0;
  return { all: active + inactive, active, inactive };
}

/** This merchant's product, or null for a product that is missing or belongs to someone else. */
export function getMerchantProduct(merchantId: string, id: string) {
  return prisma.product.findFirst({ where: { id, merchantId } });
}

/** Every category A–Z, for the product form's select. */
export function listCategoryOptions() {
  return prisma.category.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}
