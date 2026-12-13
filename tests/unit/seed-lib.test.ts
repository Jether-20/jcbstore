// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Seed logic (US-09) with Prisma, Better Auth and password checks mocked.
const mocks = vi.hoisted(() => {
  const product = { findMany: vi.fn(), createMany: vi.fn() };
  const merchantProfile = { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() };
  return {
    product,
    merchantProfile,
    settingFindUnique: vi.fn(),
    settingCreate: vi.fn(),
    categoryFindUnique: vi.fn(),
    categoryFindFirst: vi.fn(),
    categoryCreate: vi.fn(),
    userFindUnique: vi.fn(),
    userUpdate: vi.fn(),
    signUpEmail: vi.fn(),
    verifyPassword: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("better-auth/crypto", () => ({ verifyPassword: mocks.verifyPassword }));
vi.mock("@/lib/auth", () => ({ auth: { api: { signUpEmail: mocks.signUpEmail } } }));
vi.mock("@/lib/db", () => ({
  prisma: {
    setting: { findUnique: mocks.settingFindUnique, create: mocks.settingCreate },
    category: {
      findUnique: mocks.categoryFindUnique,
      findFirst: mocks.categoryFindFirst,
      create: mocks.categoryCreate,
    },
    user: { findUnique: mocks.userFindUnique, update: mocks.userUpdate },
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({ merchantProfile: mocks.merchantProfile, product: mocks.product }),
  },
}));

const { newReport, runSeed, seedMerchant, seedOwner, seedSettings, seedCategories } =
  await import("../../scripts/seed-lib");
const { MERCHANTS, CATEGORIES } = await import("../../scripts/seed-data");

const PASSWORD = "seed-password-123";
const brew = MERCHANTS[0];
const categoryIds = new Map(CATEGORIES.map((c, i) => [c.name, `cat-${i}`]));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settingFindUnique.mockResolvedValue(null);
  mocks.categoryFindUnique.mockResolvedValue(null);
  mocks.categoryFindFirst.mockResolvedValue(null);
  mocks.categoryCreate.mockImplementation(({ data }) => Promise.resolve({ id: `new-${data.slug}` }));
  mocks.userFindUnique.mockResolvedValue(null);
  mocks.signUpEmail.mockImplementation(({ body }) => Promise.resolve({ user: { id: `user-${body.email}` } }));
  mocks.merchantProfile.findUnique.mockResolvedValue(null);
  mocks.merchantProfile.findFirst.mockResolvedValue(null);
  mocks.merchantProfile.create.mockImplementation(({ data }) => Promise.resolve({ id: `profile-${data.slug}` }));
  mocks.product.findMany.mockResolvedValue([]);
});

describe("seedSettings", () => {
  it("creates the settings row with the doc values in bps and centavos", async () => {
    const report = newReport();
    await seedSettings(report);
    expect(mocks.settingCreate).toHaveBeenCalledWith({
      data: {
        id: 1,
        platformFeeBps: 500,
        defaultCommissionBps: 1000,
        minCommissionBps: 500,
        maxCommissionBps: 3000,
        attributionDays: 30,
        returnWindowDays: 7,
        minPayoutCentavos: 50000,
      },
    });
  });

  it("never changes an existing row (an admin may have edited it)", async () => {
    mocks.settingFindUnique.mockResolvedValue({ id: 1 });
    await seedSettings(newReport());
    expect(mocks.settingCreate).not.toHaveBeenCalled();
  });
});

describe("seedCategories", () => {
  it("reuses a category found by slug or by name, and creates the rest", async () => {
    mocks.categoryFindUnique.mockImplementation(({ where }) =>
      Promise.resolve(where.slug === "coffee" ? { id: "old-coffee" } : null),
    );
    mocks.categoryFindFirst.mockImplementation(({ where }) =>
      Promise.resolve(where.name.equals === "Home & Living" ? { id: "old-home" } : null),
    );
    const ids = await seedCategories(newReport());
    expect(ids.get("Coffee")).toBe("old-coffee");
    expect(ids.get("Home & Living")).toBe("old-home");
    expect(ids.get("Tech Accessories")).toBe("new-tech-accessories");
    expect(mocks.categoryCreate).toHaveBeenCalledTimes(5);
  });
});

describe("seedOwner", () => {
  it("creates the account through Better Auth and sets the seed-data name", async () => {
    const id = await seedOwner(brew.owner, PASSWORD, newReport());
    expect(id).toBe("user-brewhaven@jcbstore.test");
    expect(mocks.signUpEmail).toHaveBeenCalledWith({
      body: { name: "Brew Haven Owner", email: "brewhaven@jcbstore.test", password: PASSWORD },
    });
    expect(mocks.userUpdate).toHaveBeenCalledWith({
      where: { id },
      data: { firstName: "Brew Haven", lastName: "Owner", name: "Brew Haven Owner" },
    });
  });

  it("reuses an existing seed account without changing it", async () => {
    mocks.userFindUnique.mockResolvedValue({ id: "u1", accounts: [{ password: "hash" }] });
    mocks.verifyPassword.mockResolvedValue(true);
    const report = newReport();
    expect(await seedOwner(brew.owner, PASSWORD, report)).toBe("u1");
    expect(mocks.verifyPassword).toHaveBeenCalledWith({ hash: "hash", password: PASSWORD });
    expect(mocks.signUpEmail).not.toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(report.existing).toContain("account brewhaven@jcbstore.test");
  });

  it("skips an account someone else registered (the password does not match)", async () => {
    mocks.userFindUnique.mockResolvedValue({ id: "stranger", accounts: [{ password: "hash" }] });
    mocks.verifyPassword.mockResolvedValue(false);
    const report = newReport();
    expect(await seedOwner(brew.owner, PASSWORD, report)).toBeNull();
    expect(report.skipped[0]).toContain("brewhaven@jcbstore.test");
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("skips an account without a password (another sign-in method)", async () => {
    mocks.userFindUnique.mockResolvedValue({ id: "stranger", accounts: [] });
    expect(await seedOwner(brew.owner, PASSWORD, newReport())).toBeNull();
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
  });
});

describe("seedMerchant", () => {
  it("creates an approved store and its products in centavos and bps with the public image", async () => {
    await seedMerchant(brew, "u1", categoryIds, newReport());
    expect(mocks.merchantProfile.create.mock.calls[0][0].data).toMatchObject({
      userId: "u1",
      storeName: "Brew Haven Coffee",
      slug: "brew-haven-coffee",
      status: "APPROVED",
      approvedAt: expect.any(Date),
    });
    const data = mocks.product.createMany.mock.calls[0][0].data;
    expect(data).toHaveLength(9);
    expect(data.find((p: { slug: string }) => p.slug === "cold-brew-1l")).toEqual({
      merchantId: "profile-brew-haven-coffee",
      slug: "cold-brew-1l",
      name: "Cold Brew (1L)",
      description: expect.any(String),
      categoryId: categoryIds.get("Coffee"),
      priceCentavos: 38000,
      stock: 20,
      commissionRateBps: 1200,
      imageUrls: ["/images/products/brew-haven-coffee/cold-brew-1l.webp"],
    });
  });

  it("creates the pending store without products or approval date", async () => {
    const lola = MERCHANTS.find((m) => m.status === "PENDING")!;
    await seedMerchant(lola, "u6", categoryIds, newReport());
    expect(mocks.merchantProfile.create.mock.calls[0][0].data).toMatchObject({ status: "PENDING", approvedAt: null });
    expect(mocks.product.createMany).not.toHaveBeenCalled();
  });

  it("keeps an existing store as it is and adds only missing products", async () => {
    mocks.merchantProfile.findUnique.mockResolvedValue({ id: "p1" });
    mocks.product.findMany.mockResolvedValue(
      brew.products.slice(0, 8).map((p) => ({ slug: p.slug, merchantId: "p1" })),
    );
    await seedMerchant(brew, "u1", categoryIds, newReport());
    expect(mocks.merchantProfile.create).not.toHaveBeenCalled();
    expect(mocks.product.createMany.mock.calls[0][0].data.map((p: { slug: string }) => p.slug)).toEqual([
      brew.products[8].slug,
    ]);
  });

  it("creates nothing on a second run", async () => {
    mocks.merchantProfile.findUnique.mockResolvedValue({ id: "p1" });
    mocks.product.findMany.mockResolvedValue(brew.products.map((p) => ({ slug: p.slug, merchantId: "p1" })));
    await seedMerchant(brew, "u1", categoryIds, newReport());
    expect(mocks.product.createMany).not.toHaveBeenCalled();
  });

  it("skips a store name another merchant already uses", async () => {
    mocks.merchantProfile.findFirst.mockResolvedValue({ id: "someone-else" });
    const report = newReport();
    await seedMerchant(brew, "u1", categoryIds, report);
    expect(mocks.merchantProfile.create).not.toHaveBeenCalled();
    expect(mocks.product.createMany).not.toHaveBeenCalled();
    expect(report.skipped[0]).toContain("Brew Haven Coffee");
  });

  it("never takes over a product slug another merchant uses", async () => {
    mocks.merchantProfile.findUnique.mockResolvedValue({ id: "p1" });
    mocks.product.findMany.mockResolvedValue([{ slug: "americano", merchantId: "real-merchant" }]);
    const report = newReport();
    await seedMerchant(brew, "u1", categoryIds, report);
    const slugs = mocks.product.createMany.mock.calls[0][0].data.map((p: { slug: string }) => p.slug);
    expect(slugs).not.toContain("americano");
    expect(slugs).toHaveLength(8);
    expect(report.skipped).toEqual(["product americano: the slug is used by another merchant"]);
  });
});

describe("runSeed", () => {
  it("seeds 6 owners and 45 products and no admin, customer or affiliate", async () => {
    const report = await runSeed(PASSWORD);
    const emails = mocks.signUpEmail.mock.calls.map(([{ body }]) => body.email);
    expect(emails).toEqual([
      "brewhaven@jcbstore.test",
      "sweetcrumbs@jcbstore.test",
      "habi@jcbstore.test",
      "lakad@jcbstore.test",
      "gadgetnook@jcbstore.test",
      "lolanena@jcbstore.test",
    ]);
    const products = mocks.product.createMany.mock.calls.flatMap(([{ data }]) => data);
    expect(products).toHaveLength(45);
    expect(report.skipped).toEqual([]);
  });

  it("does not create a store for a skipped owner", async () => {
    mocks.userFindUnique.mockImplementation(({ where }) =>
      Promise.resolve(where.email === "habi@jcbstore.test" ? { id: "stranger", accounts: [{ password: "h" }] } : null),
    );
    mocks.verifyPassword.mockResolvedValue(false);
    await runSeed(PASSWORD);
    const stores = mocks.merchantProfile.create.mock.calls.map(([{ data }]) => data.slug);
    expect(stores).not.toContain("habi-home-and-living");
    expect(stores).toHaveLength(5);
  });
});
