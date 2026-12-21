import type { Metadata } from "next";
import Link from "next/link";
import { Package, Plus } from "lucide-react";
import { requireMerchant } from "@/server/auth/session";
import {
  countMerchantProducts,
  listMerchantProducts,
  PRODUCT_FILTERS,
  type ProductFilter,
} from "@/lib/merchant-products";
import { formatPercent } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { cn } from "@/lib/utils";
import { ProductRowMenu, SavedToast } from "./ProductRowActions";
import { ProductImage } from "@/components/ProductCard";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Products" };

const LABEL: Record<ProductFilter, string> = { all: "All", active: "Active", inactive: "Inactive" };
const EMPTY: Record<ProductFilter, string> = {
  all: "Add your first product to start selling.",
  active: "No active products.",
  inactive: "No inactive products.",
};

function parseFilter(value: string | string[] | undefined): ProductFilter {
  return PRODUCT_FILTERS.includes(value as ProductFilter) ? (value as ProductFilter) : "all";
}

function ActiveBadge({ active, byAdmin }: { active: boolean; byAdmin: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        byAdmin
          ? "bg-danger-50 text-danger-800"
          : active
            ? "bg-success-50 text-success-800"
            : "bg-neutral-100 text-neutral-700",
      )}
    >
      {byAdmin ? "Deactivated by admin" : active ? "Active" : "Inactive"}
    </span>
  );
}

// US-08 (FR-MER-03/04/05): an approved merchant's own products. Only this merchant's rows are read.
export default async function MerchantProductsPage(props: PageProps<"/merchant/products">) {
  const { merchant } = await requireMerchant("/merchant/products");
  const searchParams = await props.searchParams;
  const filter = parseFilter(searchParams.status);
  const saved = searchParams.saved === "created" || searchParams.saved === "updated" ? searchParams.saved : null;
  const [counts, products] = await Promise.all([
    countMerchantProducts(merchant.id),
    listMerchantProducts(merchant.id, filter),
  ]);

  return (
    <div className="space-y-6">
      {saved && <SavedToast kind={saved} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Products</h1>
        {counts.all > 0 && (
          <Button asChild>
            <Link href="/merchant/products/new">
              <Plus aria-hidden />
              Add product
            </Link>
          </Button>
        )}
      </div>

      {counts.all > 0 && (
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {PRODUCT_FILTERS.map((f) => {
            const active = f === filter;
            return (
              <Link
                key={f}
                href={f === "all" ? "/merchant/products" : `/merchant/products?status=${f}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                  active
                    ? "border-transparent bg-primary-50 text-primary-700"
                    : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100",
                )}
              >
                {LABEL[f]}
                <span className="tabular-nums">{counts[f]}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <Card className="overflow-hidden py-0">
        {products.length === 0 ? (
          <EmptyState icon={Package} message={EMPTY[filter]}>
            {filter === "all" && (
              <Button asChild>
                <Link href="/merchant/products/new">
                  <Plus aria-hidden />
                  Add product
                </Link>
              </Button>
            )}
          </EmptyState>
        ) : (
          <>
            <Table className="hidden md:table">
              <TableHeader className="bg-neutral-100">
                <TableRow className="border-neutral-200 hover:bg-transparent">
                  <TableHead className="px-4 text-xs font-medium text-neutral-600">Product</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Category</TableHead>
                  <TableHead className="text-right text-xs font-medium text-neutral-600">Price</TableHead>
                  <TableHead className="text-right text-xs font-medium text-neutral-600">Stock</TableHead>
                  <TableHead className="text-right text-xs font-medium text-neutral-600">Commission</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Status</TableHead>
                  <TableHead className="w-12 px-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((p) => (
                  <TableRow key={p.id} className="border-neutral-200">
                    <TableCell className="px-4">
                      <div className="flex items-center gap-3">
                        <ProductImage product={p} sizes="48px" className="w-12 shrink-0 rounded-md" />
                        <Link href={`/merchant/products/${p.id}/edit`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                      </div>
                    </TableCell>
                    <TableCell>{p.category.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPeso(p.priceCentavos)}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.stock.toLocaleString("en-PH")}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPercent(p.commissionRateBps)}</TableCell>
                    <TableCell>
                      <ActiveBadge active={p.isActive} byAdmin={p.adminDeactivatedAt !== null} />
                    </TableCell>
                    <TableCell className="px-4 text-right">
                      <ProductRowMenu
                        id={p.id}
                        name={p.name}
                        active={p.isActive}
                        lockedByAdmin={p.adminDeactivatedAt !== null}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <ul className="divide-y divide-neutral-200 md:hidden" aria-label="Products">
              {products.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <ProductImage product={p} sizes="56px" className="w-14 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      href={`/merchant/products/${p.id}/edit`}
                      className="block truncate font-medium hover:underline"
                    >
                      {p.name}
                    </Link>
                    <p className="text-sm text-neutral-600 tabular-nums">
                      {formatPeso(p.priceCentavos)} · {p.stock.toLocaleString("en-PH")} in stock
                    </p>
                    <ActiveBadge active={p.isActive} byAdmin={p.adminDeactivatedAt !== null} />
                  </div>
                  <ProductRowMenu
                    id={p.id}
                    name={p.name}
                    active={p.isActive}
                    lockedByAdmin={p.adminDeactivatedAt !== null}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
