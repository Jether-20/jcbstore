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

/** Longest search text kept (US-11); longer input is cut. */
export const MAX_QUERY_LENGTH = 100;

/** The `?q=` search text (US-11): trimmed, inner spaces collapsed, at most 100 characters. Blank means no search. */
export function parseQuery(raw: string | string[] | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const q = raw.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH).trim();
  return q || undefined;
}

/**
 * Escapes LIKE wildcards so a search for "50%" or "a_b" matches those characters, not any text.
 * Prisma's `contains` passes the text to ILIKE as is; PostgreSQL's escape character is "\\".
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}

/**
 * URL of a product list page. Defaults are left out (no ?page=1, no ?sort=newest), so each page
 * has one URL. Changing the category or the sort links to page 1; the search is kept.
 */
export function productsHref({
  q,
  category,
  page = 1,
  sort = "newest",
}: {
  q?: string;
  category?: string;
  page?: number;
  sort?: ProductSort;
}): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  if (sort !== "newest") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/products?${query}` : "/products";
}

/** The URL of each sort option for a search and category (the Sort dropdown); each starts at page 1. */
export function sortHrefs({ q, category }: { q?: string; category?: string } = {}): Record<ProductSort, string> {
  return {
    newest: productsHref({ q, category, sort: "newest" }),
    "price-asc": productsHref({ q, category, sort: "price-asc" }),
    "price-desc": productsHref({ q, category, sort: "price-desc" }),
  };
}
