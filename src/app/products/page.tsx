import Link from "next/link";
import { redirect } from "next/navigation";
import { PackageSearch } from "lucide-react";
import { countProducts, findCategoryBySlug, listCategories, listProductPage, type CategoryLink } from "@/lib/products";
import { PRODUCTS_PER_PAGE, resolvePage, totalPages } from "@/server/domain/pagination";
import { PRODUCT_SORTS, parseSort, productsHref, type ProductSort } from "@/server/domain/product-list";
import { ProductCard } from "@/components/ProductCard";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SortSelect } from "./SortSelect";

/** The selected category, or undefined for "All" (also for an unknown slug, e.g. after a rename). */
async function activeCategory(category: string | string[] | undefined) {
  return typeof category === "string" ? findCategoryBySlug(category) : undefined;
}

export async function generateMetadata(props: PageProps<"/products">) {
  const active = await activeCategory((await props.searchParams).category);
  return { title: active?.name ?? "Shop" };
}

/** docs/05 8.2: a sidebar on desktop, horizontal scrolling pills on mobile. */
function CategoryNav({ categories, active, sort }: { categories: CategoryLink[]; active?: string; sort: ProductSort }) {
  const items = [{ name: "All", slug: undefined }, ...categories];
  return (
    <nav aria-label="Categories">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
        {items.map((c) => {
          const current = c.slug === active;
          return (
            <li key={c.slug ?? "all"} className="shrink-0">
              <Link
                href={productsHref({ category: c.slug, sort })}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "block rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap lg:rounded-md",
                  current
                    ? "bg-primary-50 text-primary-700"
                    : "bg-white text-neutral-700 shadow-xs hover:bg-neutral-100 lg:bg-transparent lg:shadow-none",
                )}
              >
                {c.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default async function ProductsPage(props: PageProps<"/products">) {
  const { category, page: rawPage, sort: rawSort } = await props.searchParams;
  const sort = parseSort(rawSort);
  const [categories, active] = await Promise.all([listCategories(), activeCategory(category)]);

  const total = await countProducts(active?.slug);
  const pageCount = totalPages(total, PRODUCTS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(productsHref({ category: active?.slug, sort, page: resolved.redirectTo }));
  const products = await listProductPage(resolved.page, PRODUCTS_PER_PAGE, active?.slug, sort);
  const sortHrefs = Object.fromEntries(
    PRODUCT_SORTS.map((s) => [s.value, productsHref({ category: active?.slug, sort: s.value })]),
  ) as Record<ProductSort, string>;

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[200px_1fr] lg:gap-8 lg:space-y-0">
      <aside className="lg:pt-16">
        <CategoryNav categories={categories} active={active?.slug} sort={sort} />
      </aside>

      <section className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold text-neutral-900">{active?.name ?? "All products"}</h1>
            <p className="text-sm text-neutral-600">
              {total} {total === 1 ? "product" : "products"}
            </p>
          </div>
          {total > 1 && <SortSelect value={sort} hrefs={sortHrefs} />}
        </header>

        {products.length === 0 ? (
          <EmptyState
            icon={PackageSearch}
            message={active ? "No products in this category yet." : "No products yet. Check back soon."}
          >
            <Button variant="outline" asChild>
              {active ? <Link href="/products">See all products</Link> : <Link href="/">Back to home</Link>}
            </Button>
          </EmptyState>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}

        <Pagination
          page={resolved.page}
          pageCount={pageCount}
          hrefFor={(page) => productsHref({ category: active?.slug, sort, page })}
        />
      </section>
    </div>
  );
}
