import { beforeEach, describe, expect, it, vi } from "vitest";

// Store queries (US-08): only active products of APPROVED merchants are ever read.
const mocks = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), categoryFindMany: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    product: { findMany: mocks.findMany, findFirst: mocks.findFirst, count: mocks.count },
    category: { findMany: mocks.categoryFindMany },
  },
}));

const {
  visibleProduct,
  listProducts,
  listCategories,
  getProductBySlug,
  getProductsByIds,
  countProducts,
  listProductPage,
} = await import("@/lib/products");
const VISIBLE = { isActive: true, merchant: { status: "APPROVED" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.findFirst.mockResolvedValue(null);
  mocks.count.mockResolvedValue(0);
  mocks.categoryFindMany.mockResolvedValue([]);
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

  it("searches visible product names, ignoring case (US-11)", async () => {
    await countProducts({ q: "mug" });
    expect(mocks.count.mock.calls[0][0].where).toEqual({
      ...VISIBLE,
      name: { contains: "mug", mode: "insensitive" },
    });
    await listProductPage(1, 12, { category: "home-and-living", q: "mug" });
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      ...VISIBLE,
      category: { slug: "home-and-living" },
      name: { contains: "mug", mode: "insensitive" },
    });
  });

  it("searches % and _ as text, not as wildcards (US-11)", async () => {
    await countProducts({ q: "50%_" });
    expect(mocks.count.mock.calls[0][0].where.name).toEqual({ contains: "50\\%\\_", mode: "insensitive" });
  });

  it("returns undefined for a hidden product (the page shows 404)", async () => {
    expect(await getProductBySlug("hidden")).toBeUndefined();
  });
});
