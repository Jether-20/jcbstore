import "server-only";
import { cache } from "react";
import { prisma, type Product as ProductRow } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { escapeLike, type ProductSort } from "@/server/domain/product-list";
import {
  allowsTypos,
  searchWords,
  SEARCH_WEIGHTS,
  SUGGESTION_LIMIT,
  WORD_SIMILARITY_THRESHOLD,
} from "@/server/domain/search";

/**
 * What the store may show (US-08, FR-CAT-01, FR-CAT-08, BR-10): active products of APPROVED
 * merchants. Products of pending, rejected or suspended merchants, and deactivated products,
 * are hidden everywhere: lists, product pages, the cart and checkout.
 */
export const visibleProduct = {
  isActive: true,
  merchant: { status: "APPROVED" },
} as const satisfies Prisma.ProductWhereInput;

/** A product with its category and its merchant's store name, for the store pages. */
export type Product = ProductRow & {
  category: { name: string; slug: string };
  merchant: { storeName: string; slug: string };
};
export type CategoryLink = { name: string; slug: string };

const withRelations = {
  category: { select: { name: true, slug: true } },
  merchant: { select: { storeName: true, slug: true } },
} as const;

/** What a store product list shows: a category (by slug) and a search (US-11, smart search US-11b). */
export type ProductFilter = { category?: string; q?: string };

function visibleIn({ category }: ProductFilter = {}): Prisma.ProductWhereInput {
  return { ...visibleProduct, ...(category && { category: { slug: category } }) };
}

/** Visible products, or only those in the category with this slug. */
export function listProducts(categorySlug?: string): Promise<Product[]> {
  return prisma.product.findMany({
    where: visibleIn({ category: categorySlug }),
    include: withRelations,
    orderBy: categorySlug ? { name: "asc" } : [{ category: { name: "asc" } }, { name: "asc" }],
  });
}

/** How many visible products match the filter (US-10, US-11). */
export async function countProducts(filter: ProductFilter = {}): Promise<number> {
  if (filter.q) {
    const [{ count }] = await runSearch<{ count: bigint }>(
      (from) => Prisma.sql`SELECT count(*) AS count ${from}`,
      filter.q,
      filter.category,
    );
    return Number(count);
  }
  return prisma.product.count({ where: visibleIn(filter) });
}

/** Sort orders (US-18). Newest breaks price ties and the id breaks the rest, so pages never overlap. */
const ORDER_BY = {
  // Relevance needs a search (smart search below); a plain list falls back to newest.
  relevance: [{ createdAt: "desc" }, { id: "desc" }],
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  "price-asc": [{ priceCentavos: "asc" }, { createdAt: "desc" }, { id: "desc" }],
  "price-desc": [{ priceCentavos: "desc" }, { createdAt: "desc" }, { id: "desc" }],
} as const satisfies Record<ProductSort, Prisma.ProductOrderByWithRelationInput[]>;

/** One page of visible products (US-10), newest first unless another sort is chosen (US-18). */
export function listProductPage(
  page: number,
  perPage: number,
  filter: ProductFilter = {},
  sort: ProductSort = "newest",
): Promise<Product[]> {
  if (filter.q) return searchProductPage(filter.q, filter.category, sort, page, perPage);
  return prisma.product.findMany({
    where: visibleIn(filter),
    include: withRelations,
    orderBy: [...ORDER_BY[sort]],
    skip: (page - 1) * perPage,
    take: perPage,
  });
}

// ---------------------------------------------------------------- store page (US-37)

/** A public store: only what `/store/[slug]` shows. Never the contact or GCash number. */
export type PublicStore = { id: string; storeName: string; slug: string; description: string };

/** An APPROVED store by slug, or undefined: pending, rejected, suspended and unknown stores are "not found". */
export async function getStoreBySlug(slug: string): Promise<PublicStore | undefined> {
  return (
    (await prisma.merchantProfile.findFirst({
      where: { slug, status: "APPROVED" },
      select: { id: true, storeName: true, slug: true, description: true },
    })) ?? undefined
  );
}

/** How many visible products this store has. */
export function countStoreProducts(merchantId: string): Promise<number> {
  return prisma.product.count({ where: { ...visibleProduct, merchantId } });
}

/** One page of this store's visible products, newest first. */
export function listStoreProductPage(merchantId: string, page: number, perPage: number): Promise<Product[]> {
  return prisma.product.findMany({
    where: { ...visibleProduct, merchantId },
    include: withRelations,
    orderBy: [...ORDER_BY.newest],
    skip: (page - 1) * perPage,
    take: perPage,
  });
}

// ---------------------------------------------------------------- smart search (US-11b)

/**
 * FROM and WHERE of a search: visible products (and the category, if any) where every word matches
 * somewhere. A word matches when it is in the name, category, store name or description as written
 * (any case), or, for words of 4+ letters, when it is close to a word of the name, category or store
 * name (pg_trgm word similarity, so small typos still match). Uses the trigram indexes.
 */
function searchFrom(words: string[], category?: string): Prisma.Sql {
  const conditions = words.map((word) => {
    const pattern = `%${escapeLike(word)}%`;
    const asWritten = Prisma.sql`(p.name ILIKE ${pattern} OR c.name ILIKE ${pattern}
      OR m.store_name ILIKE ${pattern} OR p.description ILIKE ${pattern})`;
    if (!allowsTypos(word)) return asWritten;
    return Prisma.sql`(${asWritten} OR ${word} <% p.name OR ${word} <% c.name OR ${word} <% m.store_name)`;
  });
  return Prisma.sql`FROM products p
    JOIN categories c ON c.id = p.category_id
    JOIN merchant_profiles m ON m.id = p.merchant_id
    WHERE p.is_active AND m.status = 'APPROVED'
    ${category ? Prisma.sql`AND c.slug = ${category}` : Prisma.empty}
    AND ${Prisma.join(conditions, " AND ")}`;
}

/**
 * Relevance of a product to a search: for each word, its best match (name 3, category 2, store 2,
 * description 1, times how close it is), added up; the whole search in the name adds 2, and at the
 * start of the name 1 more. Closeness is strict word similarity: whole words, so "bred" is closer to
 * "Bread" than to "Beaded Bracelet" (plain word similarity scores both 0.6).
 */
function searchScore(words: string[], q: string): Prisma.Sql {
  const perWord = words.map(
    (word) => Prisma.sql`GREATEST(
      ${SEARCH_WEIGHTS.name} * strict_word_similarity(${word}, p.name),
      ${SEARCH_WEIGHTS.category} * strict_word_similarity(${word}, c.name),
      ${SEARCH_WEIGHTS.store} * strict_word_similarity(${word}, m.store_name),
      CASE WHEN p.description ILIKE ${`%${escapeLike(word)}%`} THEN ${SEARCH_WEIGHTS.description} ELSE 0 END
    )`,
  );
  const phrase = escapeLike(q.toLowerCase());
  return Prisma.sql`(${Prisma.join(perWord, " + ")}
    + CASE WHEN p.name ILIKE ${`%${phrase}%`} THEN 2 ELSE 0 END
    + CASE WHEN p.name ILIKE ${`${phrase}%`} THEN 1 ELSE 0 END)`;
}

/** Runs a search query with the typo threshold set for this transaction only. */
async function runSearch<T>(build: (from: Prisma.Sql) => Prisma.Sql, q: string, category?: string): Promise<T[]> {
  const words = searchWords(q);
  const [, rows] = await prisma.$transaction([
    prisma.$executeRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(WORD_SIMILARITY_THRESHOLD)}, true)`,
    prisma.$queryRaw<T[]>(build(searchFrom(words, category))),
  ]);
  return rows;
}

const SEARCH_ORDER = {
  relevance: Prisma.sql`score DESC, p.created_at DESC, p.id DESC`,
  newest: Prisma.sql`p.created_at DESC, p.id DESC`,
  "price-asc": Prisma.sql`p.price_centavos ASC, p.created_at DESC, p.id DESC`,
  "price-desc": Prisma.sql`p.price_centavos DESC, p.created_at DESC, p.id DESC`,
} as const satisfies Record<ProductSort, Prisma.Sql>;

/** Ids of one page of search results, best match first unless another sort is chosen. */
function searchIds(q: string, category: string | undefined, sort: ProductSort, limit: number, offset: number) {
  const words = searchWords(q);
  return runSearch<{ id: string }>(
    (from) => Prisma.sql`SELECT p.id, ${searchScore(words, q)} AS score ${from}
      ORDER BY ${SEARCH_ORDER[sort]} LIMIT ${limit} OFFSET ${offset}`,
    q,
    category,
  );
}

async function searchProductPage(
  q: string,
  category: string | undefined,
  sort: ProductSort,
  page: number,
  perPage: number,
): Promise<Product[]> {
  const ids = (await searchIds(q, category, sort, perPage, (page - 1) * perPage)).map((r) => r.id);
  const products = await prisma.product.findMany({ where: { id: { in: ids } }, include: withRelations });
  const byId = new Map(products.map((p) => [p.id, p]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** A live search suggestion (US-11b): just what the dropdown shows. */
export type ProductSuggestion = {
  slug: string;
  name: string;
  storeName: string;
  priceCentavos: number;
  imageUrl: string | null;
  inStock: boolean;
};

/** The best matches for a search, for the dropdown under the search box (at most 6). */
export async function suggestProducts(q: string): Promise<ProductSuggestion[]> {
  const ids = (await searchIds(q, undefined, "relevance", SUGGESTION_LIMIT, 0)).map((r) => r.id);
  const products = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      slug: true,
      name: true,
      priceCentavos: true,
      imageUrls: true,
      stock: true,
      merchant: { select: { storeName: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return ids.flatMap((id) => {
    const p = byId.get(id);
    if (!p) return [];
    return [
      {
        slug: p.slug,
        name: p.name,
        storeName: p.merchant.storeName,
        priceCentavos: p.priceCentavos,
        imageUrl: p.imageUrls[0] ?? null,
        inStock: p.stock > 0,
      },
    ];
  });
}

/** Categories that have at least one visible product, A–Z (shop filter). */
export function listCategories(): Promise<CategoryLink[]> {
  return prisma.category.findMany({
    where: { products: { some: visibleProduct } },
    select: { name: true, slug: true },
    orderBy: { name: "asc" },
  });
}

/** Any category by slug, also one without visible products (its list is then empty). */
export async function findCategoryBySlug(slug: string): Promise<CategoryLink | undefined> {
  return (await prisma.category.findUnique({ where: { slug }, select: { name: true, slug: true } })) ?? undefined;
}

/** A visible product, or undefined (the page then shows 404). Read once per request (page and title). */
export const getProductBySlug = cache(async (slug: string): Promise<Product | undefined> => {
  return (await prisma.product.findFirst({ where: { slug, ...visibleProduct }, include: withRelations })) ?? undefined;
});

/** Visible products with these ids; hidden ones are left out (cart, checkout). */
export function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return prisma.product.findMany({ where: { id: { in: ids }, ...visibleProduct }, include: withRelations });
}
