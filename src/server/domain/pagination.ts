/** Store product lists show 12 products per page (FR-CAT-05). */
export const PRODUCTS_PER_PAGE = 12;

/** Number of pages for this many items; an empty list still has one (empty) page. */
export function totalPages(totalItems: number, perPage: number): number {
  return Math.max(1, Math.ceil(totalItems / perPage));
}

export type PageResolution = { page: number } | { redirectTo: number };

/**
 * Turns the `?page=` value into a page to show (US-10). Missing means page 1. Anything that is
 * not a whole number of at least 1 redirects to page 1; a page past the end (however large)
 * redirects to the last page. "02" or "1.0" redirect too, so every page has one URL.
 */
export function resolvePage(raw: string | string[] | undefined, pageCount: number): PageResolution {
  if (raw === undefined) return { page: 1 };
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) return { redirectTo: 1 };
  const page = Number(raw);
  return page > pageCount ? { redirectTo: pageCount } : { page };
}

/**
 * Page links to show: always the first and last page, and the pages next to the current one.
 * Gaps become "gap". e.g. page 5 of 10 → 1 … 4 5 6 … 10.
 */
export function pageLinks(current: number, pageCount: number): (number | "gap")[] {
  const pages = new Set([1, pageCount, current - 1, current, current + 1]);
  // Show a single hidden page instead of a gap ("1 2 3", not "1 … 3").
  if (current - 2 === 2) pages.add(2);
  if (current + 2 === pageCount - 1) pages.add(pageCount - 1);
  const sorted = [...pages].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);

  const links: (number | "gap")[] = [];
  for (const p of sorted) {
    const last = links.at(-1);
    if (typeof last === "number" && p > last + 1) links.push("gap");
    links.push(p);
  }
  return links;
}
