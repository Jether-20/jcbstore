import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PackageSearch } from "lucide-react";
import { countStoreProducts, getStoreBySlug, listStoreProductPage } from "@/lib/products";
import { PRODUCTS_PER_PAGE, resolvePage, totalPages } from "@/server/domain/pagination";
import { storeHref } from "@/server/domain/product-list";
import { cardImageLoad, ProductCard } from "@/components/ProductCard";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { Button } from "@/components/ui/button";

export async function generateMetadata(props: PageProps<"/store/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const store = await getStoreBySlug(slug);
  return { title: store?.storeName ?? "Store not found" };
}

/**
 * Public store page (US-37, FR-MER-09): the store name, description and its visible products,
 * 12 per page, newest first. Only APPROVED stores; the rest are 404. The contact and GCash numbers
 * are never shown (Product Owner decision, Dec 22).
 */
export default async function StorePage(props: PageProps<"/store/[slug]">) {
  const [{ slug }, { page: rawPage }] = await Promise.all([props.params, props.searchParams]);
  const store = await getStoreBySlug(slug);
  if (!store) notFound();

  const total = await countStoreProducts(store.id);
  const pageCount = totalPages(total, PRODUCTS_PER_PAGE);
  const resolved = resolvePage(rawPage, pageCount);
  if ("redirectTo" in resolved) redirect(storeHref(store.slug, resolved.redirectTo));
  const products = await listStoreProductPage(store.id, resolved.page, PRODUCTS_PER_PAGE);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold break-words text-neutral-900">{store.storeName}</h1>
        <p className="max-w-prose break-words whitespace-pre-line text-neutral-700">{store.description}</p>
        <p className="text-sm text-neutral-600">
          {total} {total === 1 ? "product" : "products"}
        </p>
      </header>

      {products.length === 0 ? (
        <EmptyState icon={PackageSearch} message="This store has no products yet.">
          <Button variant="outline" asChild>
            <Link href="/products">See all products</Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
          {products.map((p, i) => (
            <ProductCard key={p.id} product={p} load={cardImageLoad(i)} />
          ))}
        </div>
      )}

      <Pagination page={resolved.page} pageCount={pageCount} hrefFor={(page) => storeHref(store.slug, page)} />
    </div>
  );
}
