import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Package, Search } from "lucide-react";
import { requireAdmin } from "@/server/auth/session";
import { formatPeso } from "@/server/domain/money";
import { resolvePage, totalPages } from "@/server/domain/pagination";
import {
  ADMIN_PRODUCTS_PER_PAGE,
  countAdminProducts,
  listAdminProducts,
  MAX_PRODUCT_QUERY,
  productQuery,
} from "@/server/services/admin-products";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProductActiveButton } from "./ProductActiveButton";

export const metadata: Metadata = { title: "Products" };

const href = (q: string, page = 1) => {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/products?${query}` : "/admin/products";
};

/** Active, hidden by its merchant, or deactivated by an admin (only an admin can undo that). */
function ProductStatus({ isActive, byAdmin }: { isActive: boolean; byAdmin: boolean }) {
  if (byAdmin) return <StatusBadge status="REJECTED" label="Deactivated by admin" />;
  return isActive ? (
    <StatusBadge status="APPROVED" label="Active" />
  ) : (
    <StatusBadge status="INACTIVE" label="Inactive" />
  );
}

/**
 * Every product of every store (US-34, FR-ADM-04): name, store, category, price, stock and status,
 * 20 per page, search by name. The admin deactivates a bad listing or activates it again.
 */
export default async function AdminProductsPage(props: PageProps<"/admin/products">) {
  await requireAdmin("/admin/products");
  const params = await props.searchParams;
  const q = productQuery(params.q);
  const count = await countAdminProducts(q);
  const pageCount = totalPages(count, ADMIN_PRODUCTS_PER_PAGE);
  const resolved = resolvePage(params.page, pageCount);
  if ("redirectTo" in resolved) redirect(href(q, resolved.redirectTo));
  const products = await listAdminProducts(q, resolved.page);

  const rows = products.map((p) => ({
    id: p.id,
    name: p.name,
    storeHref: p.isActive ? `/products/${p.slug}` : null,
    store: p.merchant.storeName,
    category: p.category.name,
    price: formatPeso(p.priceCentavos),
    stock: p.stock.toLocaleString("en-PH"),
    isActive: p.isActive,
    byAdmin: p.adminDeactivatedAt !== null,
  }));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Products</h1>
        <p className="text-sm text-neutral-600">
          {count} {count === 1 ? "product" : "products"}
          {q && ` matching “${q}”`}
        </p>
      </div>

      <form role="search" action="/admin/products" className="flex max-w-md gap-2">
        <label htmlFor="product-search" className="sr-only">
          Search products by name
        </label>
        <Input
          id="product-search"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={MAX_PRODUCT_QUERY}
          placeholder="Search by name"
        />
        <Button type="submit" variant="outline">
          <Search aria-hidden />
          Search
        </Button>
      </form>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-white shadow-sm">
          <EmptyState icon={Package} message={q ? `No products match “${q}”.` : "No products yet."} />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-neutral-100 text-left text-xs font-medium text-neutral-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Store
                  </th>
                  <th scope="col" className="hidden px-4 py-3 lg:table-cell">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Price
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Stock
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-medium text-neutral-900">
                      {row.storeHref ? (
                        <Link href={row.storeHref} className="hover:underline">
                          {row.name}
                        </Link>
                      ) : (
                        row.name
                      )}
                    </td>
                    <td className="px-4 py-3 text-neutral-600">{row.store}</td>
                    <td className="hidden px-4 py-3 text-neutral-600 lg:table-cell">{row.category}</td>
                    <td className="px-4 py-3 text-right text-neutral-900 tabular-nums">{row.price}</td>
                    <td className="px-4 py-3 text-right text-neutral-600 tabular-nums">{row.stock}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <ProductStatus isActive={row.isActive} byAdmin={row.byAdmin} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ProductActiveButton id={row.id} name={row.name} storeName={row.store} byAdmin={row.byAdmin} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={resolved.page} pageCount={pageCount} hrefFor={(p) => href(q, p)} />
        </>
      )}
    </div>
  );
}
