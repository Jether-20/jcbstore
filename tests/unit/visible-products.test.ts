import { beforeEach, describe, expect, it, vi } from "vitest";

// Store queries (US-08): only active products of APPROVED merchants are ever read.
const mocks = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn(), categoryFindMany: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    product: { findMany: mocks.findMany, findFirst: mocks.findFirst },
    category: { findMany: mocks.categoryFindMany },
  },
}));

const { visibleProduct, listProducts, listCategories, getProductBySlug, getProductsByIds } =
  await import("@/lib/products");
const VISIBLE = { isActive: true, merchant: { status: "APPROVED" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.findFirst.mockResolvedValue(null);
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

  it("returns undefined for a hidden product (the page shows 404)", async () => {
    expect(await getProductBySlug("hidden")).toBeUndefined();
  });
});
