/** Sort orders of the store product list (US-18, FR-CAT-06). Newest is the default. */
export const PRODUCT_SORTS = [
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
] as const;

export type ProductSort = (typeof PRODUCT_SORTS)[number]["value"];

/** The `?sort=` value as a sort order; missing or unknown means newest. */
export function parseSort(raw: string | string[] | undefined): ProductSort {
  return PRODUCT_SORTS.find((s) => s.value === raw)?.value ?? "newest";
}

/**
 * URL of a product list page. Defaults are left out (no ?page=1, no ?sort=newest), so each page
 * has one URL. Changing the category or the sort links to page 1.
 */
export function productsHref({
  category,
  page = 1,
  sort = "newest",
}: {
  category?: string;
  page?: number;
  sort?: ProductSort;
}): string {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (sort !== "newest") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/products?${query}` : "/products";
}

/** The URL of each sort option for a category (the Sort dropdown); each starts at page 1. */
export function sortHrefs(category?: string): Record<ProductSort, string> {
  return {
    newest: productsHref({ category, sort: "newest" }),
    "price-asc": productsHref({ category, sort: "price-asc" }),
    "price-desc": productsHref({ category, sort: "price-desc" }),
  };
}
