import { beforeEach, describe, expect, it, vi } from "vitest";

// createCategoryAction and renameCategoryAction (US-05) with the admin guard, Prisma and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/db", () => ({ prisma: { category: { create: mocks.create, update: mocks.update } } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { createCategoryAction, renameCategoryAction } = await import("@/app/admin/categories/actions");

const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const prismaError = (code: string) => Object.assign(new Error(code), { code });

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
  mocks.create.mockResolvedValue({});
  mocks.update.mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin check (called directly, without the page)", () => {
  it.each([
    ["createCategoryAction", () => createCategoryAction(undefined, form({ name: "Coffee" }))],
    ["renameCategoryAction", () => renameCategoryAction(undefined, form({ id: ID, name: "Coffee" }))],
  ])("%s does nothing for a guest or a customer (the guard redirects)", async (_, call) => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT:/"));
    await expect(call()).rejects.toThrow("REDIRECT:/");
    expect(mocks.requireAdmin).toHaveBeenCalledWith("/admin/categories");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("createCategoryAction", () => {
  it("creates the category with a cleaned name and a slug made from it", async () => {
    const result = await createCategoryAction(undefined, form({ name: "  Tea  & Non-Coffee " }));
    expect(mocks.create).toHaveBeenCalledWith({ data: { name: "Tea & Non-Coffee", slug: "tea-and-non-coffee" } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/categories");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/products");
    expect(result?.savedAt).toEqual(expect.any(Number));
  });

  it("shows a field error and keeps the typed name", async () => {
    const result = await createCategoryAction(undefined, form({ name: "<script>" }));
    expect(result).toEqual({
      nameError: "Start with a letter. Use letters, numbers, spaces and & - ' , . only.",
      name: "<script>",
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("shows the duplicate error when the name or slug is taken (any case)", async () => {
    mocks.create.mockRejectedValue(prismaError("P2002"));
    const result = await createCategoryAction(undefined, form({ name: "COFFEE" }));
    expect(result).toEqual({ nameError: "A category with this name already exists.", name: "COFFEE" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a slug sent by the form", async () => {
    const result = await createCategoryAction(undefined, form({ name: "Coffee", slug: "evil" }));
    expect(result?.formError).toBe("Could not save the category. Please try again.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("shows a retry message when the database fails", async () => {
    mocks.create.mockRejectedValue(new Error("db down"));
    const result = await createCategoryAction(undefined, form({ name: "Coffee" }));
    expect(result).toEqual({ formError: "Could not save the category. Please try again.", name: "Coffee" });
  });
});

describe("renameCategoryAction", () => {
  it("renames and makes a new slug from the new name", async () => {
    const result = await renameCategoryAction(undefined, form({ id: ID, name: "Home & Living" }));
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: ID },
      data: { name: "Home & Living", slug: "home-and-living" },
    });
    expect(result?.savedAt).toEqual(expect.any(Number));
  });

  it("shows the duplicate error", async () => {
    mocks.update.mockRejectedValue(prismaError("P2002"));
    const result = await renameCategoryAction(undefined, form({ id: ID, name: "Coffee" }));
    expect(result?.nameError).toBe("A category with this name already exists.");
  });

  it("says so when the category was removed meanwhile", async () => {
    mocks.update.mockRejectedValue(prismaError("P2025"));
    const result = await renameCategoryAction(undefined, form({ id: ID, name: "Coffee" }));
    expect(result?.formError).toBe("This category no longer exists. Refresh the page.");
  });

  it("refuses a bad id without touching the database", async () => {
    const result = await renameCategoryAction(undefined, form({ id: "1 OR 1=1", name: "Coffee" }));
    expect(result?.formError).toBe("Could not save the category. Please try again.");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows the name error for an empty name", async () => {
    const result = await renameCategoryAction(undefined, form({ id: ID, name: " " }));
    expect(result).toEqual({ nameError: "Enter a category name.", name: " " });
  });
});
