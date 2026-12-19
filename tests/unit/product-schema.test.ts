import { describe, expect, it } from "vitest";
import { isAllowedImageUrl, productSchema } from "@/lib/validation/product";

const MERCHANT = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const OTHER = "019b1d2e-3f40-7a5b-8c6d-000000000000";
const CATEGORY = "019b1d2e-3f40-7a5b-8c6d-111111111111";
const LIMITS = { minCommissionBps: 500, maxCommissionBps: 3000 };
const BLOB = `https://abc123.public.blob.vercel-storage.com/products/${MERCHANT}/0d6f5d1e-8b1a-4c1e-9a3b-2f4c5d6e7f80.webp`;
const LOCAL = `/uploads/products/${MERCHANT}/0d6f5d1e-8b1a-4c1e-9a3b-2f4c5d6e7f80.webp`;
const SEED = "/images/products/sweet-crumbs-bakery/ube-cheesecake.webp";

const valid = {
  name: "  Ube   Cheesecake ",
  description: "Creamy ube cheesecake on a graham crust, 8 inches.",
  categoryId: CATEGORY,
  price: "1,299.50",
  stock: "12",
  commission: "12.5",
  imageUrls: JSON.stringify([BLOB, SEED]),
};

const parse = (fields: Record<string, string>) => productSchema(LIMITS, MERCHANT).safeParse(fields);
function firstError(fields: Record<string, string>, field: string) {
  const result = parse(fields);
  return result.success ? undefined : result.error.issues.find((i) => i.path[0] === field)?.message;
}

describe("productSchema (US-08)", () => {
  it("cleans and converts a valid product", () => {
    const result = parse(valid);
    expect(result.success && result.data).toEqual({
      name: "Ube Cheesecake",
      description: "Creamy ube cheesecake on a graham crust, 8 inches.",
      categoryId: CATEGORY,
      price: 129950,
      stock: 12,
      commission: 1250,
      imageUrls: [BLOB, SEED],
    });
  });

  it("rejects fields the server sets (merchant, slug, active flag)", () => {
    for (const extra of ["merchantId", "slug", "isActive", "id"]) {
      const result = parse({ ...valid, [extra]: "x" });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].code).toBe("unrecognized_keys");
    }
  });

  it("checks the name and description", () => {
    expect(firstError({ ...valid, name: "" }, "name")).toBe("Enter a product name.");
    expect(firstError({ ...valid, name: "A" }, "name")).toBe("Use at least 2 characters.");
    expect(firstError({ ...valid, name: "x".repeat(81) }, "name")).toBe("Use at most 80 characters.");
    expect(firstError({ ...valid, name: "<b>Cake</b>" }, "name")).toBe("Do not use < or > in the name.");
    expect(firstError({ ...valid, description: "Too short" }, "description")).toBe("Use at least 20 characters.");
    expect(firstError({ ...valid, description: "x".repeat(2001) }, "description")).toBe("Use at most 2000 characters.");
  });

  it("requires a category", () => {
    expect(firstError({ ...valid, categoryId: "" }, "categoryId")).toBe("Choose a category.");
    expect(firstError({ ...valid, categoryId: "1" }, "categoryId")).toBe("Choose a category.");
  });

  it("rejects prices with more than 2 decimals", () => {
    expect(firstError({ ...valid, price: "99.999" }, "price")).toBe("Use at most 2 decimal places.");
    expect(firstError({ ...valid, price: "-5" }, "price")).toBeDefined();
  });

  it.each([
    ["0", 0],
    ["99,999", 99_999],
  ])("accepts stock %s", (stock, value) => {
    const result = parse({ ...valid, stock });
    expect(result.success && result.data.stock).toBe(value);
  });

  it.each(["", "-1", "2.5", "1e3", "100000", "abc"])("rejects stock %j", (stock) => {
    expect(firstError({ ...valid, stock }, "stock")).toBeDefined();
  });

  it("keeps the commission within the settings", () => {
    expect(firstError({ ...valid, commission: "4.9" }, "commission")).toBe("Choose from 5% to 30%.");
    expect(firstError({ ...valid, commission: "30.5" }, "commission")).toBe("Choose from 5% to 30%.");
    expect(parse({ ...valid, commission: "5" }).success).toBe(true);
    expect(parse({ ...valid, commission: "30" }).success).toBe(true);
    // Up to 2 decimals, the same as the admin settings (US-33).
    expect(parse({ ...valid, commission: "12.25" }).success).toBe(true);
    expect(firstError({ ...valid, commission: "12.255" }, "commission")).toBeDefined();
  });

  it("needs 1 to 5 images, without duplicates", () => {
    expect(firstError({ ...valid, imageUrls: "[]" }, "imageUrls")).toBe("Add at least one image.");
    expect(firstError({ ...valid, imageUrls: "" }, "imageUrls")).toBe("Add at least one image.");
    const six = Array.from({ length: 6 }, (_, i) => `/images/products/a/p${i}.webp`);
    expect(firstError({ ...valid, imageUrls: JSON.stringify(six) }, "imageUrls")).toBe("Use at most 5 images.");
    const dup = parse({ ...valid, imageUrls: JSON.stringify([SEED, SEED]) });
    expect(dup.success && dup.data.imageUrls).toEqual([SEED]);
  });

  it("rejects image lists that are not JSON string arrays", () => {
    for (const imageUrls of ["not json", "{}", "[1]", '"x"']) {
      expect(firstError({ ...valid, imageUrls }, "imageUrls")).toBe("Could not read the images. Upload them again.");
    }
  });

  it("rejects images from other sites or other merchants", () => {
    const other = BLOB.replace(MERCHANT, OTHER);
    for (const url of ["https://evil.example/x.webp", other, "javascript:alert(1)"]) {
      expect(firstError({ ...valid, imageUrls: JSON.stringify([url]) }, "imageUrls")).toBe(
        "Use only images uploaded here.",
      );
    }
  });
});

describe("isAllowedImageUrl", () => {
  it("allows this merchant's uploads and the seeded images", () => {
    expect(isAllowedImageUrl(BLOB, MERCHANT)).toBe(true);
    expect(isAllowedImageUrl(LOCAL, MERCHANT)).toBe(true);
    expect(isAllowedImageUrl(SEED, MERCHANT)).toBe(true);
  });

  it.each([
    ["another merchant's Blob image", BLOB.replace(MERCHANT, OTHER)],
    ["another merchant's local upload", LOCAL.replace(MERCHANT, OTHER)],
    ["plain http", BLOB.replace("https:", "http:")],
    ["a query string", `${BLOB}?x=1`],
    [
      "a look-alike host",
      BLOB.replace(".public.blob.vercel-storage.com", ".public.blob.vercel-storage.com.evil.example"),
    ],
    ["a non-WebP file", BLOB.replace(".webp", ".svg")],
    ["a path that leaves the folder", `/images/products/../../uploads/x.webp`],
    ["a protocol-relative URL", "//evil.example/images/products/a/b.webp"],
    ["any other site", "https://example.com/products/x.webp"],
  ])("rejects %s", (_, url) => {
    expect(isAllowedImageUrl(url, MERCHANT)).toBe(false);
  });
});
