import { describe, expect, it } from "vitest";
import { parseSort, productsHref, sortHrefs } from "@/server/domain/product-list";

describe("parseSort (US-18)", () => {
  it.each([
    ["newest", "newest"],
    ["price-asc", "price-asc"],
    ["price-desc", "price-desc"],
  ] as const)("reads %s", (raw, sort) => {
    expect(parseSort(raw)).toBe(sort);
  });

  it.each([undefined, "", "price", "PRICE-ASC", "oldest"])("falls back to newest for %j", (raw) => {
    expect(parseSort(raw)).toBe("newest");
  });

  it("falls back to newest for a repeated parameter", () => {
    expect(parseSort(["price-asc", "price-desc"])).toBe("newest");
  });
});

describe("productsHref (US-10, US-18)", () => {
  it("leaves out the defaults", () => {
    expect(productsHref({})).toBe("/products");
    expect(productsHref({ page: 1, sort: "newest" })).toBe("/products");
  });

  it("keeps the category, sort and page", () => {
    expect(productsHref({ category: "coffee" })).toBe("/products?category=coffee");
    expect(productsHref({ sort: "price-asc" })).toBe("/products?sort=price-asc");
    expect(productsHref({ page: 3 })).toBe("/products?page=3");
    expect(productsHref({ category: "coffee", sort: "price-desc", page: 2 })).toBe(
      "/products?category=coffee&sort=price-desc&page=2",
    );
  });

  it("encodes the category", () => {
    expect(productsHref({ category: "a&b" })).toBe("/products?category=a%26b");
  });
});

describe("sortHrefs (US-18)", () => {
  it("links each sort option to page 1 of the same category", () => {
    expect(sortHrefs("coffee")).toEqual({
      newest: "/products?category=coffee",
      "price-asc": "/products?category=coffee&sort=price-asc",
      "price-desc": "/products?category=coffee&sort=price-desc",
    });
    expect(sortHrefs().newest).toBe("/products");
  });
});
