import { suggestProducts } from "@/lib/products";
import { parseQuery } from "@/server/domain/product-list";
import { MIN_SUGGEST_LENGTH } from "@/server/domain/search";

/**
 * Live search suggestions (US-11b): GET /api/search/suggest?q=… returns the best matching visible
 * products for the dropdown under the search box. Public and read-only: only what product cards
 * already show. Shared caches keep each answer for a short while, as many shoppers type the same.
 */
export async function GET(request: Request) {
  const q = parseQuery(new URL(request.url).searchParams.get("q") ?? undefined);
  const products = q && [...q].length >= MIN_SUGGEST_LENGTH ? await suggestProducts(q) : [];
  return Response.json(
    { products },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=60" } },
  );
}
