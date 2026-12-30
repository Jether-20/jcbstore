// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATEGORIES, MERCHANTS, SETTINGS, seedImageUrl } from "../../scripts/seed-data";
import { productSchema } from "@/lib/validation/product";
import { merchantApplicationSchema } from "@/lib/validation/merchant";
import { formatReturnWindow } from "@/server/domain/earnings";
import { slugify } from "@/server/domain/slug";

// US-09: scripts/seed-data.ts must match docs/seed-data.md exactly, and pass the app's own rules.
const doc = readFileSync(path.join(process.cwd(), "docs/seed-data.md"), "utf8");
const cells = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((c) => c.trim().replace(/^`|`$/g, ""));
const pesos = (text: string) => Number(text.replace(/,/g, ""));
const percent = (text: string) => Number(text.replace("%", ""));

/** The table rows of one "### Store — `slug`" section of the doc. */
function docProducts(merchantSlug: string) {
  const stores = doc.split("\n## 6.")[0];
  const section = stores.split("\n### ").find((s) => s.split("\n")[0].includes(`\`${merchantSlug}\``)) ?? "";
  return section
    .split("\n")
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Product") && !l.startsWith("| ---"))
    .map((l) => {
      const [name, slug, category, price, stock, commission] = cells(l);
      return { name, slug, category, price: pesos(price), stock: Number(stock), commission: percent(commission) };
    });
}

const products = MERCHANTS.flatMap((m) => m.products.map((p) => ({ ...p, merchant: m })));

describe("seed data matches docs/seed-data.md", () => {
  it("has the settings of section 2", () => {
    expect(doc).toContain(`| Platform fee       | ${SETTINGS.platformFeePercent}%`);
    expect(doc).toContain(`| Default commission | ${SETTINGS.defaultCommissionPercent}%`);
    expect(doc).toContain(
      `| Commission range   | ${SETTINGS.minCommissionPercent}% – ${SETTINGS.maxCommissionPercent}%`,
    );
    expect(doc).toContain(`| Attribution window | ${SETTINGS.attributionDays} days`);
    expect(doc).toContain(`| Return window      | ${formatReturnWindow(SETTINGS.returnWindowDays)} |`);
    expect(doc).toContain(`| Minimum payout     | ₱${SETTINGS.minPayoutPesos}`);
  });

  it("has the 7 categories of section 4, with slugs made the app's way", () => {
    expect(CATEGORIES).toHaveLength(7);
    for (const { name, slug } of CATEGORIES) {
      expect(doc).toMatch(new RegExp(`\\| ${name.replace(/[&]/g, "\\&")}\\s+\\| \`${slug}\``));
      expect(slugify(name)).toBe(slug);
    }
  });

  it("has 6 merchants: 5 approved, Lola Nena's Kakanin pending without products", () => {
    expect(MERCHANTS).toHaveLength(6);
    expect(MERCHANTS.filter((m) => m.status === "APPROVED")).toHaveLength(5);
    const lola = MERCHANTS.find((m) => m.slug === "lola-nenas-kakanin");
    expect(lola).toMatchObject({ status: "PENDING", products: [] });
  });

  it("uses the owner emails and names of section 3", () => {
    for (const { owner, storeName, status } of MERCHANTS) {
      const row = doc.split("\n").find((l) => l.includes(`\`${owner.email}\``));
      expect(row, owner.email).toBeDefined();
      const [name, , role, profile] = cells(row!);
      expect(name).toBe(`${owner.firstName} ${owner.lastName}`);
      expect(role).toBe("CUSTOMER");
      expect(profile).toContain(storeName);
      expect(profile).toContain(status);
      expect(owner.email.endsWith("@jcbstore.test")).toBe(true);
    }
  });

  it.each(MERCHANTS.map((m) => [m.storeName, m] as const))("%s has the products of section 5", (_, merchant) => {
    const expected = docProducts(merchant.slug);
    const actual = merchant.products.map(({ name, slug, category, price, stock, commission }) => ({
      name,
      slug,
      category,
      price,
      stock,
      commission,
    }));
    expect(actual).toEqual(expected);
    expect(doc).toContain(`_${merchant.description}_`);
  });

  it("has 45 products with unique slugs", () => {
    expect(products).toHaveLength(45);
    expect(new Set(products.map((p) => p.slug)).size).toBe(45);
  });
});

describe("seed data passes the app's rules", () => {
  const limits = {
    minCommissionBps: SETTINGS.minCommissionPercent * 100,
    maxCommissionBps: SETTINGS.maxCommissionPercent * 100,
  };

  it.each(products.map((p) => [p.slug, p] as const))("%s is a valid product with an image file", (_, p) => {
    const url = seedImageUrl(p.merchant.slug, p.slug);
    const result = productSchema(limits, "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3").safeParse({
      name: p.name,
      description: p.description,
      categoryId: "019b1d2e-3f40-7a5b-8c6d-111111111111",
      price: String(p.price),
      stock: String(p.stock),
      commission: String(p.commission),
      imageUrls: JSON.stringify([url]),
    });
    expect(result.error?.issues ?? []).toEqual([]);
    expect(CATEGORIES.map((c) => c.name)).toContain(p.category);
    expect(existsSync(path.join(process.cwd(), "public", url))).toBe(true);
  });

  it.each(MERCHANTS.map((m) => [m.storeName, m] as const))("%s is a valid merchant application", (_, m) => {
    const result = merchantApplicationSchema.safeParse({
      storeName: m.storeName,
      description: m.description,
      contactNumber: m.phone,
      gcashNumber: m.phone,
    });
    expect(result.error?.issues ?? []).toEqual([]);
    expect(slugify(m.storeName)).toBe(m.slug);
    expect(m.phone).toMatch(/^0917\d{7}$/);
  });
});
