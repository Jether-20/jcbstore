import { beforeEach, describe, expect, it, vi } from "vitest";

// Store queries (US-08): only active products of APPROVED merchants are ever read.
const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  count: vi.fn(),
  categoryFindMany: vi.fn(),
  executeRaw: vi.fn(),
  queryRaw: vi.fn(),
  merchantFindFirst: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    product: { findMany: mocks.findMany, findFirst: mocks.findFirst, count: mocks.count },
    category: { findMany: mocks.categoryFindMany },
    merchantProfile: { findFirst: mocks.merchantFindFirst },
    $executeRaw: mocks.executeRaw,
    $queryRaw: mocks.queryRaw,
    $transaction: (steps: Promise<unknown>[]) => Promise.all(steps),
  },
}));

/** The SQL text and values of the last search query (smart search, US-11b). */
function lastSearch(): { sql: string; values: unknown[] } {
  const query = mocks.queryRaw.mock.calls.at(-1)![0];
  return { sql: query.sql.replace(/\s+/g, " "), values: query.values };
}

const {
  visibleProduct,
  listProducts,
  listCategories,
  getProductBySlug,
  getProductsByIds,
  countProducts,
  listProductPage,
  getStoreBySlug,
  countStoreProducts,
  listStoreProductPage,
} = await import("@/lib/products");
const VISIBLE = { isActive: true, merchant: { status: "APPROVED" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.findFirst.mockResolvedValue(null);
  mocks.count.mockResolvedValue(0);
  mocks.categoryFindMany.mockResolvedValue([]);
  mocks.merchantFindFirst.mockResolvedValue(null);
});

describe("visible products", () => {
  it("is active products of approved merchants", () => {
    expect(visibleProduct).toEqual(VISIBLE);
  });

  it("filters every store query", async () => {
    await listProducts();
    expect(mocks.findMany.mock.calls[0][0].where).toEqual(VISIBLE);
    await listProducts("coffee");
    expect(mocks.findMany.mock.calls[1][0].where).toEqual({ ...VISIBLE, category: { slug: "coffee" } });
    await getProductsByIds(["a"]);
    expect(mocks.findMany.mock.calls[2][0].where).toEqual({ id: { in: ["a"] }, ...VISIBLE });
    await getProductBySlug("ube-cheesecake");
    expect(mocks.findFirst.mock.calls[0][0].where).toEqual({ slug: "ube-cheesecake", ...VISIBLE });
    await listCategories();
    expect(mocks.categoryFindMany.mock.calls[0][0].where).toEqual({ products: { some: VISIBLE } });
  });

  it("filters the paged product list and its count (US-10)", async () => {
    await countProducts();
    expect(mocks.count.mock.calls[0][0].where).toEqual(VISIBLE);
    await countProducts({ category: "coffee" });
    expect(mocks.count.mock.calls[1][0].where).toEqual({ ...VISIBLE, category: { slug: "coffee" } });
    await listProductPage(2, 12, { category: "coffee" });
    expect(mocks.findMany.mock.calls[0][0]).toMatchObject({
      where: { ...VISIBLE, category: { slug: "coffee" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: 12,
      take: 12,
    });
    await listProductPage(1, 12, undefined, "price-asc");
    expect(mocks.findMany.mock.calls[1][0]).toMatchObject({
      where: VISIBLE,
      orderBy: [{ priceCentavos: "asc" }, { createdAt: "desc" }, { id: "desc" }],
      skip: 0,
    });
    await listProductPage(1, 12, undefined, "price-desc");
    expect(mocks.findMany.mock.calls[2][0].orderBy[0]).toEqual({ priceCentavos: "desc" });
  });

  it("searches only visible products, every word on its own (US-11b)", async () => {
    mocks.queryRaw.mockResolvedValue([{ count: BigInt(2) }]);
    expect(await countProducts({ q: "Ceramic mug", category: "home-and-living" })).toBe(2);
    const { sql, values } = lastSearch();
    expect(sql).toContain("WHERE p.is_active AND m.status = 'APPROVED'");
    expect(sql).toContain("AND c.slug = ");
    expect(values).toContain("home-and-living");
    // Each word is searched as written in the name, category, store and description.
    expect(values.filter((v) => v === "%ceramic%")).toHaveLength(4);
    expect(values.filter((v) => v === "%mug%")).toHaveLength(4);
    expect(mocks.count).not.toHaveBeenCalled();
  });

  it("allows typos only in words of 4+ letters, with the threshold set for this query only", async () => {
    mocks.queryRaw.mockResolvedValue([{ count: BigInt(0) }]);
    await countProducts({ q: "mug" });
    expect(lastSearch().sql).not.toContain("<%");
    await countProducts({ q: "lether" });
    expect(lastSearch().sql.match(/<%/g)).toHaveLength(3); // name, category, store name
    expect(mocks.executeRaw.mock.calls.at(-1)!.slice(1)).toEqual(["0.45"]);
  });

  it("searches % and _ as text, not as wildcards (US-11)", async () => {
    mocks.queryRaw.mockResolvedValue([{ count: BigInt(0) }]);
    await countProducts({ q: "50%_" });
    expect(lastSearch().values).toContain("%50\\%\\_%");
  });

  it("orders search results by relevance unless another sort is chosen, keeping that order", async () => {
    mocks.queryRaw.mockResolvedValue([{ id: "b" }, { id: "a" }]);
    mocks.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }]);
    expect(await listProductPage(2, 12, { q: "mug" }, "relevance")).toEqual([{ id: "b" }, { id: "a" }]);
    expect(lastSearch().sql).toContain("ORDER BY score DESC, p.created_at DESC, p.id DESC LIMIT");
    expect(lastSearch().values.slice(-2)).toEqual([12, 12]);
    await listProductPage(1, 12, { q: "mug" }, "price-asc");
    expect(lastSearch().sql).toContain("ORDER BY p.price_centavos ASC");
  });

  it("returns undefined for a hidden product (the page shows 404)", async () => {
    expect(await getProductBySlug("hidden")).toBeUndefined();
  });
});

describe("store page (US-37)", () => {
  it("finds only APPROVED stores and reads only public fields", async () => {
    const store = { id: "m1", storeName: "Sweet Crumbs", slug: "sweet-crumbs", description: "Cakes." };
    mocks.merchantFindFirst.mockResolvedValue(store);
    expect(await getStoreBySlug("sweet-crumbs")).toEqual(store);
    const query = mocks.merchantFindFirst.mock.calls[0][0];
    expect(query.where).toEqual({ slug: "sweet-crumbs", status: "APPROVED" });
    expect(query.select).toEqual({ id: true, storeName: true, slug: true, description: true });
  });

  it("returns undefined for a pending, rejected, suspended or unknown store (the page shows 404)", async () => {
    expect(await getStoreBySlug("suspended-store")).toBeUndefined();
  });

  it("counts and lists only the store's visible products, newest first", async () => {
    await countStoreProducts("m1");
    expect(mocks.count.mock.calls[0][0].where).toEqual({ ...VISIBLE, merchantId: "m1" });
    await listStoreProductPage("m1", 3, 12);
    expect(mocks.findMany.mock.calls[0][0]).toMatchObject({
      where: { ...VISIBLE, merchantId: "m1" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: 24,
      take: 12,
    });
  });
});
