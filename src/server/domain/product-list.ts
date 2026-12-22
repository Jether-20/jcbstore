/**
 * Sort orders of the store product list (US-18, FR-CAT-06). Newest is the default; with a search,
 * "Best match" (relevance, US-11b) is the default and only offered then.
 */
export const PRODUCT_SORTS = [
  { value: "relevance", label: "Best match" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
] as const;

export type ProductSort = (typeof PRODUCT_SORTS)[number]["value"];

/** The default sort: best match while searching (US-11b), else newest. */
export function defaultSort(q?: string): ProductSort {
  return q ? "relevance" : "newest";
}

/** Sorts to offer: "Best match" only while searching. */
export function sortOptions(q?: string) {
  return PRODUCT_SORTS.filter((s) => q || s.value !== "relevance");
}

/** The `?sort=` value as a sort order; missing or unknown (or "relevance" without a search) means the default. */
export function parseSort(raw: string | string[] | undefined, q?: string): ProductSort {
  return sortOptions(q).find((s) => s.value === raw)?.value ?? defaultSort(q);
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
 * The default sort depends on the search (newest, or best match while searching).
 */
export function productsHref({
  q,
  category,
  page = 1,
  sort = defaultSort(q),
}: {
  q?: string;
  category?: string;
  page?: number;
  sort?: ProductSort;
}): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  // "relevance" without a search is not a sort (it falls back to newest), so it is left out too.
  if (sort !== defaultSort(q) && (q || sort !== "relevance")) params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/products?${query}` : "/products";
}

/** The URL of each sort option for a search and category (the Sort dropdown); each starts at page 1. */
export function sortHrefs({ q, category }: { q?: string; category?: string } = {}): Record<ProductSort, string> {
  return {
    relevance: productsHref({ q, category, sort: "relevance" }),
    newest: productsHref({ q, category, sort: "newest" }),
    "price-asc": productsHref({ q, category, sort: "price-asc" }),
    "price-desc": productsHref({ q, category, sort: "price-desc" }),
  };
}

/** The URL of a store page (US-37); page 1 has no `?page=`, so every page has one URL. */
export function storeHref(slug: string, page = 1): string {
  const path = `/store/${encodeURIComponent(slug)}`;
  return page > 1 ? `${path}?page=${page}` : path;
}
