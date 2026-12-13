import { describe, expect, it } from "vitest";
import { nextFreeSlug, SLUG_MAX, slugify } from "@/server/domain/slug";

describe("slugify", () => {
  it.each([
    ["Coffee", "coffee"],
    ["Lola Nena's Kakanin", "lola-nenas-kakanin"],
    ["Mang Inasal’s Grill", "mang-inasals-grill"],
    ["Tea & Non-Coffee", "tea-and-non-coffee"],
    ["Fashion & Accessories", "fashion-and-accessories"],
    ["Café", "cafe"],
    ["Ñapa  Deals", "napa-deals"],
    ["  Home   & Living  ", "home-and-living"],
    ["Kids' Toys", "kids-toys"],
    ["Ma. Clara's", "ma-claras"],
    ["4K TVs", "4k-tvs"],
    ["---Hello---", "hello"],
  ])("%j → %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("matches every category slug in docs/seed-data.md", () => {
    expect(
      [
        "Coffee",
        "Tea & Non-Coffee",
        "Cakes & Desserts",
        "Pastries & Bread",
        "Home & Living",
        "Fashion & Accessories",
        "Tech Accessories",
      ].map(slugify),
    ).toEqual([
      "coffee",
      "tea-and-non-coffee",
      "cakes-and-desserts",
      "pastries-and-bread",
      "home-and-living",
      "fashion-and-accessories",
      "tech-accessories",
    ]);
  });

  it("gives the same slug for names that differ only in case or accents", () => {
    expect(slugify("COFFEE")).toBe(slugify("coffee"));
    expect(slugify("Café")).toBe(slugify("Cafe"));
  });

  it("is empty when nothing a-z or 0-9 is left", () => {
    expect(slugify("!!!")).toBe("");
    expect(slugify("日本")).toBe("");
    expect(slugify("")).toBe("");
  });

  it(`is at most ${SLUG_MAX} characters and does not cut a word in half`, () => {
    const slug = slugify("Handmade Ceramic Mugs and Plates for Everyday Coffee Lovers Everywhere");
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(slug).toBe("handmade-ceramic-mugs-and-plates-for-everyday-coffee-lovers");
    expect(slugify("a".repeat(80))).toBe("a".repeat(SLUG_MAX));
  });
});

describe("nextFreeSlug (US-08)", () => {
  it("uses the base when it is free", () => {
    expect(nextFreeSlug("ube-cheesecake", [])).toBe("ube-cheesecake");
  });

  it("adds -2, -3… when taken", () => {
    expect(nextFreeSlug("ube-cheesecake", ["ube-cheesecake"])).toBe("ube-cheesecake-2");
    expect(nextFreeSlug("ube-cheesecake", ["ube-cheesecake", "ube-cheesecake-2"])).toBe("ube-cheesecake-3");
    expect(nextFreeSlug("ube-cheesecake", ["ube-cheesecake-2"])).toBe("ube-cheesecake");
  });

  it("uses the fallback for an empty base", () => {
    expect(nextFreeSlug("", [])).toBe("product");
    expect(nextFreeSlug("", ["product"])).toBe("product-2");
  });

  it("never goes past SLUG_MAX", () => {
    const base = "a".repeat(SLUG_MAX);
    const slug = nextFreeSlug(base, [base]);
    expect(slug).toHaveLength(SLUG_MAX);
    expect(slug.endsWith("-2")).toBe(true);
  });
});
