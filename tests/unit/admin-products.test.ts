import { beforeEach, describe, expect, it, vi } from "vitest";

// US-34: the admin product list, deactivate and activate, with the database, session and cache mocked.
const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  findMany: vi.fn(),
  executeRaw: vi.fn(),
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: { $executeRaw: mocks.executeRaw, product: { count: mocks.count, findMany: mocks.findMany } },
}));
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { countAdminProducts, listAdminProducts, productQuery, setProductActiveByAdmin } =
  await import("@/server/services/admin-products");
const { setProductActiveByAdminAction } = await import("@/app/admin/products/actions");

const ID = "019b1d2e-3f40-7a00-8000-000000000001";
const NOW = new Date("2026-12-22T01:00:00Z");
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  mocks.executeRaw.mockResolvedValue(1);
  mocks.findMany.mockResolvedValue([]);
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
});

describe("productQuery (US-34)", () => {
  it("trims the search, cuts it at 100 characters, and ignores repeated params", () => {
    expect(productQuery("  ube  ")).toBe("ube");
    expect(productQuery("x".repeat(150))).toHaveLength(100);
    expect(productQuery(["a", "b"])).toBe("");
    expect(productQuery(undefined)).toBe("");
  });
});

describe("listAdminProducts (US-34)", () => {
  it("lists every store's products by name, 20 per page", async () => {
    await listAdminProducts("", 3);
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, orderBy: [{ name: "asc" }, { id: "asc" }], skip: 40, take: 20 }),
    );
  });

  it("searches % and _ as text, not wildcards (security review L1)", async () => {
    await countAdminProducts("50%_off");
    expect(mocks.count).toHaveBeenCalledWith({ where: { name: { contains: "50\\%\\_off", mode: "insensitive" } } });
  });

  it("searches by name, ignoring case, in the list and the count", async () => {
    await listAdminProducts("Ube", 1);
    await countAdminProducts("Ube");
    const where = { name: { contains: "Ube", mode: "insensitive" } };
    expect(mocks.findMany.mock.calls[0][0].where).toEqual(where);
    expect(mocks.count).toHaveBeenCalledWith({ where });
  });
});

describe("setProductActiveByAdmin (US-34)", () => {
  const sqlOf = () => (mocks.executeRaw.mock.calls[0][0] as TemplateStringsArray).join("?").replace(/\s+/g, " ");

  it("deactivates a product no admin has deactivated, saving the merchant's own state", async () => {
    expect(await setProductActiveByAdmin(ID, false, NOW)).toBe(true);
    expect(sqlOf()).toContain("SET active_before_admin = is_active, is_active = false, admin_deactivated_at = ?");
    expect(sqlOf()).toContain("WHERE id = ?::uuid AND admin_deactivated_at IS NULL");
    expect(mocks.executeRaw.mock.calls[0].slice(1)).toEqual([NOW, NOW, ID]);
  });

  it("activates only a product an admin deactivated, back to the merchant's own state (security review M1)", async () => {
    expect(await setProductActiveByAdmin(ID, true, NOW)).toBe(true);
    expect(sqlOf()).toContain("SET is_active = COALESCE(active_before_admin, true), active_before_admin = NULL");
    expect(sqlOf()).toContain("WHERE id = ?::uuid AND admin_deactivated_at IS NOT NULL");
  });

  it("changes nothing when the product moved on", async () => {
    mocks.executeRaw.mockResolvedValue(0);
    expect(await setProductActiveByAdmin(ID, false, NOW)).toBe(false);
  });
});

describe("setProductActiveByAdminAction (US-34)", () => {
  it("deactivates, logs the admin and refreshes the store", async () => {
    expect(await setProductActiveByAdminAction(undefined, form({ id: ID, active: "false" }))).toEqual({
      ok: true,
      message: "Product deactivated. It is hidden from the store, and the merchant cannot activate it again.",
    });
    const log = JSON.parse((console.info as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(log).toEqual({ event: "product.admin_deactivated", adminId: "admin-1", productId: ID });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("activates again", async () => {
    const result = await setProductActiveByAdminAction(undefined, form({ id: ID, active: "true" }));
    expect(result?.message).toBe("Product activated. It is back to how its merchant had it.");
  });

  it("checks the admin before anything else", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(setProductActiveByAdminAction(undefined, form({ id: ID, active: "false" }))).rejects.toThrow(
      "REDIRECT",
    );
    expect(mocks.executeRaw).not.toHaveBeenCalled();
  });

  it("refuses tampered fields and says when the product moved on", async () => {
    const stale = { error: "This product changed since you opened the page. Refresh to see its status." };
    const tampered: Record<string, string>[] = [
      { id: "x", active: "false" },
      { id: ID, active: "maybe" },
      { id: ID, active: "false", stock: "0" },
    ];
    for (const fields of tampered) {
      expect(await setProductActiveByAdminAction(undefined, form(fields))).toEqual(stale);
    }
    expect(mocks.executeRaw).not.toHaveBeenCalled();
    mocks.executeRaw.mockResolvedValue(0);
    expect(await setProductActiveByAdminAction(undefined, form({ id: ID, active: "false" }))).toEqual(stale);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
