import Link from "next/link";
import { redirect } from "next/navigation";
import { PackageSearch, SearchX } from "lucide-react";
import { countProducts, findCategoryBySlug, listCategories, listProductPage, type CategoryLink } from "@/lib/products";
import { PRODUCTS_PER_PAGE, resolvePage, totalPages } from "@/server/domain/pagination";
import { parseQuery, parseSort, productsHref, sortHrefs, type ProductSort } from "@/server/domain/product-list";
import { cardImageLoad, ProductCard } from "@/components/ProductCard";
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
  const { category, q: rawQuery } = await props.searchParams;
  const q = parseQuery(rawQuery);
  if (q) return { title: `Search: ${q}` };
  const active = await activeCategory(category);
  return { title: active?.name ?? "Shop" };
}

/** docs/05 8.2: a sidebar on desktop, horizontal scrolling pills on mobile. */
function CategoryNav({
  categories,
  active,
  q,
  sort,
}: {
  categories: CategoryLink[];
  active?: string;
  q?: string;
  sort: ProductSort;
}) {
  const items = [{ name: "All", slug: undefined }, ...categories];
  return (
    <nav aria-label="Categories">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
        {items.map((c) => {
          const current = c.slug === active;
          return (
            <li key={c.slug ?? "all"} className="shrink-0">
              <Link
                href={productsHref({ q, category: c.slug, sort })}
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
  const { category, page: rawPage, sort: rawSort, q: rawQuery } = await props.searchParams;
  const q = parseQuery(rawQuery);
  // Best match first while searching (US-11b), else newest (US-18).
  const sort = parseSort(rawSort, q);
  const [categories, active] = await Promise.all([listCategories(), activeCategory(category)]);
  const filter = { category: active?.slug, q };

  const total = await countProducts(filter);
  const pageCount = totalPages(total, PRODUCTS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(productsHref({ ...filter, sort, page: resolved.redirectTo }));
  const products = await listProductPage(resolved.page, PRODUCTS_PER_PAGE, filter, sort);
  const count = `${total} ${total === 1 ? "product" : "products"}`;

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[200px_1fr] lg:gap-8 lg:space-y-0">
      <aside className="lg:pt-16">
        <CategoryNav categories={categories} active={active?.slug} q={q} sort={sort} />
      </aside>

      <section className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold break-words text-neutral-900">
              {q ? `Results for “${q}”` : (active?.name ?? "All products")}
            </h1>
            <p className="text-sm text-neutral-600">{q && active ? `${count} in ${active.name}` : count}</p>
          </div>
          {total > 1 && <SortSelect value={sort} hrefs={sortHrefs(filter)} q={q} />}
        </header>

        {products.length === 0 ? (
          q ? (
            <EmptyState icon={SearchX} message={`No products match “${q}”.`}>
              <Button variant="outline" asChild>
                <Link href={productsHref({ category: active?.slug, sort })}>Clear search</Link>
              </Button>
            </EmptyState>
          ) : (
            <EmptyState
              icon={PackageSearch}
              message={active ? "No products in this category yet." : "No products yet. Check back soon."}
            >
              <Button variant="outline" asChild>
                {active ? <Link href="/products">See all products</Link> : <Link href="/">Back to home</Link>}
              </Button>
            </EmptyState>
          )
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
            {products.map((p, i) => (
              <ProductCard key={p.id} product={p} load={cardImageLoad(i)} />
            ))}
          </div>
        )}

        <Pagination
          page={resolved.page}
          pageCount={pageCount}
          hrefFor={(page) => productsHref({ ...filter, sort, page })}
        />
      </section>
    </div>
  );
}
