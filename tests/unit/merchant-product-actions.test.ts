import { beforeEach, describe, expect, it, vi } from "vitest";

// Merchant product actions (US-08) with the merchant guard, Prisma, images and Next.js mocked.
const mocks = vi.hoisted(() => ({
  productCount: vi.fn(),
  requireMerchant: vi.fn(),
  getSettings: vi.fn(),
  categoryFindUnique: vi.fn(),
  productFindMany: vi.fn(),
  productFindFirst: vi.fn(),
  productCreate: vi.fn(),
  productUpdateMany: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  processProductImage: vi.fn(),
  storeProductImage: vi.fn(),
  deleteProductImages: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireMerchant: mocks.requireMerchant }));
vi.mock("@/lib/settings", () => ({ getSettings: mocks.getSettings }));
vi.mock("@/lib/db", () => ({
  prisma: {
    category: { findUnique: mocks.categoryFindUnique },
    product: {
      findMany: mocks.productFindMany,
      findFirst: mocks.productFindFirst,
      create: mocks.productCreate,
      updateMany: mocks.productUpdateMany,
      count: mocks.productCount,
    },
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/server/images/product-images", async () => {
  class ImageError extends Error {}
  return {
    ImageError,
    processProductImage: mocks.processProductImage,
    storeProductImage: mocks.storeProductImage,
    deleteProductImages: mocks.deleteProductImages,
  };
});

const { createProductAction, updateProductAction, setProductActiveAction, uploadProductImageAction } =
  await import("@/app/merchant/products/actions");
const { ImageError } = await import("@/server/images/product-images");

const MERCHANT = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const PRODUCT = "019b1d2e-3f40-7a5b-8c6d-222222222222";
const CATEGORY = "019b1d2e-3f40-7a5b-8c6d-111111111111";
const IMG1 = `/uploads/products/${MERCHANT}/0d6f5d1e-8b1a-4c1e-9a3b-2f4c5d6e7f80.webp`;
const IMG2 = "/images/products/sweet-crumbs-bakery/ube-cheesecake.webp";

const fields = {
  name: "Ube Cheesecake",
  description: "Creamy ube cheesecake on a graham crust, 8 inches.",
  categoryId: CATEGORY,
  price: "950",
  stock: "12",
  commission: "10",
  imageUrls: JSON.stringify([IMG1]),
};
const saved = {
  name: "Ube Cheesecake",
  description: "Creamy ube cheesecake on a graham crust, 8 inches.",
  categoryId: CATEGORY,
  priceCentavos: 95000,
  stock: 12,
  commissionRateBps: 1000,
  imageUrls: [IMG1],
};

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireMerchant.mockResolvedValue({ user: { id: "user-1" }, merchant: { id: MERCHANT, status: "APPROVED" } });
  mocks.getSettings.mockResolvedValue({ minCommissionBps: 500, maxCommissionBps: 3000, defaultCommissionBps: 1000 });
  mocks.categoryFindUnique.mockResolvedValue({ id: CATEGORY });
  mocks.productFindMany.mockResolvedValue([]);
  mocks.productCreate.mockResolvedValue({});
  mocks.productFindFirst.mockResolvedValue({ imageUrls: [IMG1, IMG2] });
  mocks.productUpdateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("guard", () => {
  it("runs requireMerchant first in every action (pending, suspended and customers are redirected)", async () => {
    mocks.requireMerchant.mockRejectedValue(new Error("REDIRECT:/account"));
    await expect(createProductAction(undefined, form(fields))).rejects.toThrow("REDIRECT:/account");
    await expect(updateProductAction(undefined, form({ ...fields, id: PRODUCT }))).rejects.toThrow("REDIRECT:/account");
    await expect(setProductActiveAction(undefined, form({ id: PRODUCT, active: "false" }))).rejects.toThrow(
      "REDIRECT:/account",
    );
    await expect(uploadProductImageAction(form({}))).rejects.toThrow("REDIRECT:/account");
    expect(mocks.productCreate).not.toHaveBeenCalled();
    expect(mocks.productUpdateMany).not.toHaveBeenCalled();
    expect(mocks.storeProductImage).not.toHaveBeenCalled();
  });
});

describe("createProductAction", () => {
  it("saves the product for the session's merchant with a slug from the name", async () => {
    await expect(createProductAction(undefined, form(fields))).rejects.toThrow(
      "REDIRECT:/merchant/products?saved=created",
    );
    expect(mocks.productCreate).toHaveBeenCalledWith({
      data: { ...saved, merchantId: MERCHANT, slug: "ube-cheesecake" },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("adds -2 when another product has the slug", async () => {
    mocks.productFindMany.mockResolvedValue([{ slug: "ube-cheesecake" }]);
    await expect(createProductAction(undefined, form(fields))).rejects.toThrow("REDIRECT");
    expect(mocks.productCreate.mock.calls[0][0].data.slug).toBe("ube-cheesecake-2");
  });

  it("picks again when the slug was taken at the same moment", async () => {
    mocks.productCreate.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }));
    await expect(createProductAction(undefined, form(fields))).rejects.toThrow("REDIRECT");
    expect(mocks.productCreate).toHaveBeenCalledTimes(2);
  });

  it("refuses a merchantId, slug or isActive sent in the form", async () => {
    for (const extra of ["merchantId", "slug", "isActive"]) {
      const result = await createProductAction(undefined, form({ ...fields, [extra]: "x" }));
      expect(result?.formError).toBe("Could not save the product. Please try again.");
    }
    expect(mocks.productCreate).not.toHaveBeenCalled();
  });

  it("returns field errors and keeps the typed values", async () => {
    const result = await createProductAction(undefined, form({ ...fields, price: "99.999", stock: "-1" }));
    expect(result?.fieldErrors).toEqual({
      price: "Use at most 2 decimal places.",
      stock: "Enter a whole number from 0 to 99,999.",
    });
    expect(result?.values?.price).toBe("99.999");
    expect(mocks.productCreate).not.toHaveBeenCalled();
  });

  it("refuses a category that does not exist", async () => {
    mocks.categoryFindUnique.mockResolvedValue(null);
    const result = await createProductAction(undefined, form(fields));
    expect(result?.fieldErrors).toEqual({ categoryId: "Choose a category." });
  });

  it("refuses another merchant's uploaded image", async () => {
    const other = IMG1.replace(MERCHANT, "019b1d2e-3f40-7a5b-8c6d-000000000000");
    const result = await createProductAction(undefined, form({ ...fields, imageUrls: JSON.stringify([other]) }));
    expect(result?.fieldErrors).toEqual({ imageUrls: "Use only images uploaded here." });
  });
});

describe("updateProductAction", () => {
  it("updates only this merchant's product and deletes removed images", async () => {
    await expect(updateProductAction(undefined, form({ ...fields, id: PRODUCT }))).rejects.toThrow(
      "REDIRECT:/merchant/products?saved=updated",
    );
    expect(mocks.productFindFirst).toHaveBeenCalledWith({
      where: { id: PRODUCT, merchantId: MERCHANT },
      select: { imageUrls: true },
    });
    expect(mocks.productUpdateMany).toHaveBeenCalledWith({ where: { id: PRODUCT, merchantId: MERCHANT }, data: saved });
    expect(mocks.deleteProductImages).toHaveBeenCalledWith([IMG2]);
  });

  it("says not found for another merchant's product id (nothing changes)", async () => {
    mocks.productFindFirst.mockResolvedValue(null);
    const result = await updateProductAction(undefined, form({ ...fields, id: PRODUCT }));
    expect(result).toEqual({ formError: "This product was not found." });
    expect(mocks.productUpdateMany).not.toHaveBeenCalled();
    expect(mocks.deleteProductImages).not.toHaveBeenCalled();
  });

  it("says not found when the product changed owner or vanished between the read and the update", async () => {
    mocks.productUpdateMany.mockResolvedValue({ count: 0 });
    const result = await updateProductAction(undefined, form({ ...fields, id: PRODUCT }));
    expect(result).toEqual({ formError: "This product was not found." });
    expect(mocks.deleteProductImages).not.toHaveBeenCalled();
  });

  it("says not found for a bad id", async () => {
    const result = await updateProductAction(undefined, form({ ...fields, id: "1 OR 1=1" }));
    expect(result).toEqual({ formError: "This product was not found." });
  });
});

describe("setProductActiveAction", () => {
  it("deactivates only this merchant's product", async () => {
    const result = await setProductActiveAction(undefined, form({ id: PRODUCT, active: "false" }));
    expect(mocks.productUpdateMany).toHaveBeenCalledWith({
      where: { id: PRODUCT, merchantId: MERCHANT, adminDeactivatedAt: null },
      data: { isActive: false },
    });
    expect(result).toEqual({ ok: true, message: "Product deactivated. It is hidden from the store." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("activates again", async () => {
    const result = await setProductActiveAction(undefined, form({ id: PRODUCT, active: "true" }));
    expect(mocks.productUpdateMany.mock.calls[0][0].data).toEqual({ isActive: true });
    expect(result?.ok).toBe(true);
  });

  it("says not found for another merchant's product", async () => {
    mocks.productUpdateMany.mockResolvedValue({ count: 0 });
    mocks.productCount.mockResolvedValue(0);
    const result = await setProductActiveAction(undefined, form({ id: PRODUCT, active: "false" }));
    expect(result).toEqual({ error: "This product was not found." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("cannot activate a product an admin deactivated (US-34)", async () => {
    mocks.productUpdateMany.mockResolvedValue({ count: 0 });
    mocks.productCount.mockResolvedValue(1);
    const result = await setProductActiveAction(undefined, form({ id: PRODUCT, active: "true" }));
    expect(result).toEqual({ error: "An admin deactivated this product. Only an admin can activate it again." });
    expect(mocks.productCount).toHaveBeenCalledWith({
      where: { id: PRODUCT, merchantId: MERCHANT, adminDeactivatedAt: { not: null } },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses extra fields", async () => {
    const result = await setProductActiveAction(undefined, form({ id: PRODUCT, active: "false", merchantId: "x" }));
    expect(result).toEqual({ error: "This product was not found." });
    expect(mocks.productUpdateMany).not.toHaveBeenCalled();
  });
});

describe("uploadProductImageAction", () => {
  const file = (size: number) => new File([new Uint8Array(size)], "photo.jpg", { type: "image/jpeg" });

  it("stores the processed image in the session merchant's folder", async () => {
    mocks.processProductImage.mockResolvedValue(Buffer.from("webp"));
    mocks.storeProductImage.mockResolvedValue("/uploads/products/x.webp");
    const data = new FormData();
    data.set("image", file(10));
    expect(await uploadProductImageAction(data)).toEqual({ url: "/uploads/products/x.webp" });
    expect(mocks.storeProductImage).toHaveBeenCalledWith(MERCHANT, Buffer.from("webp"));
  });

  it("refuses files over 4 MB before reading them", async () => {
    const data = new FormData();
    data.set("image", file(4 * 1024 * 1024 + 1));
    expect(await uploadProductImageAction(data)).toEqual({ error: "Use an image of at most 4 MB." });
    expect(mocks.processProductImage).not.toHaveBeenCalled();
  });

  it("passes on image errors", async () => {
    mocks.processProductImage.mockRejectedValue(new ImageError("Use a JPEG, PNG or WebP image."));
    const data = new FormData();
    data.set("image", file(10));
    expect(await uploadProductImageAction(data)).toEqual({ error: "Use a JPEG, PNG or WebP image." });
    expect(mocks.storeProductImage).not.toHaveBeenCalled();
  });

  it("asks for a file when none was sent", async () => {
    expect(await uploadProductImageAction(form({ image: "text" }))).toEqual({ error: "Choose an image to upload." });
  });
});
