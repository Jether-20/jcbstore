import { describe, expect, it } from "vitest";
import {
  storeHref,
  MAX_QUERY_LENGTH,
  escapeLike,
  parseQuery,
  parseSort,
  productsHref,
  sortHrefs,
  sortOptions,
} from "@/server/domain/product-list";

describe("parseSort (US-18)", () => {
  it.each([
    ["newest", "newest"],
    ["price-asc", "price-asc"],
    ["price-desc", "price-desc"],
  ] as const)("reads %s", (raw, sort) => {
    expect(parseSort(raw)).toBe(sort);
  });

  it.each([undefined, "", "price", "PRICE-ASC", "oldest", "relevance"])("falls back to newest for %j", (raw) => {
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
    expect(sortHrefs({ category: "coffee" })).toEqual({
      relevance: "/products?category=coffee",
      newest: "/products?category=coffee",
      "price-asc": "/products?category=coffee&sort=price-asc",
      "price-desc": "/products?category=coffee&sort=price-desc",
    });
    expect(sortHrefs().newest).toBe("/products");
  });
});

describe("sorting a search (US-11b)", () => {
  it("is best match by default while searching, and any sort can still be chosen", () => {
    expect(parseSort(undefined, "mug")).toBe("relevance");
    expect(parseSort("oldest", "mug")).toBe("relevance");
    expect(parseSort("relevance", "mug")).toBe("relevance");
    expect(parseSort("newest", "mug")).toBe("newest");
    expect(parseSort("price-asc", "mug")).toBe("price-asc");
  });

  it("offers Best match only while searching", () => {
    expect(sortOptions("mug").map((s) => s.label)).toEqual([
      "Best match",
      "Newest",
      "Price: low to high",
      "Price: high to low",
    ]);
    expect(sortOptions().map((s) => s.value)).not.toContain("relevance");
  });

  it("leaves best match out of a search URL and keeps newest in it", () => {
    expect(productsHref({ q: "mug" })).toBe("/products?q=mug");
    expect(productsHref({ q: "mug", sort: "relevance" })).toBe("/products?q=mug");
    expect(productsHref({ q: "mug", sort: "newest" })).toBe("/products?q=mug&sort=newest");
    expect(sortHrefs({ q: "mug" })).toEqual({
      relevance: "/products?q=mug",
      newest: "/products?q=mug&sort=newest",
      "price-asc": "/products?q=mug&sort=price-asc",
      "price-desc": "/products?q=mug&sort=price-desc",
    });
  });

  it("drops best match when the search is cleared", () => {
    expect(productsHref({ category: "home", sort: "relevance" })).toBe("/products?category=home");
  });
});

describe("parseQuery (US-11)", () => {
  it("trims and collapses spaces", () => {
    expect(parseQuery("  ceramic   mug ")).toBe("ceramic mug");
  });

  it.each([undefined, "", "   ", ["mug", "cup"]])("means no search for %j", (raw) => {
    expect(parseQuery(raw)).toBeUndefined();
  });

  it("keeps at most 100 characters", () => {
    expect(parseQuery("a".repeat(150))).toHaveLength(MAX_QUERY_LENGTH);
  });

  it("keeps symbols as text", () => {
    expect(parseQuery("50% off_")).toBe("50% off_");
  });
});

describe("productsHref with a search (US-11)", () => {
  it("keeps the search with the category, sort and page", () => {
    expect(productsHref({ q: "ceramic mug", category: "home", sort: "price-asc", page: 2 })).toBe(
      "/products?q=ceramic+mug&category=home&sort=price-asc&page=2",
    );
  });

  it("keeps the search in the sort links", () => {
    expect(sortHrefs({ q: "mug" })["price-desc"]).toBe("/products?q=mug&sort=price-desc");
  });
});

describe("escapeLike (US-11)", () => {
  it("escapes LIKE wildcards and the escape character", () => {
    expect(escapeLike("50% off_now")).toBe("50\\% off\\_now");
    expect(escapeLike("a\\b")).toBe("a\\\\b");
    expect(escapeLike("ceramic mug")).toBe("ceramic mug");
  });
});

describe("storeHref (US-37)", () => {
  it("leaves page 1 out so every page has one URL", () => {
    expect(storeHref("sweet-crumbs")).toBe("/store/sweet-crumbs");
    expect(storeHref("sweet-crumbs", 1)).toBe("/store/sweet-crumbs");
    expect(storeHref("sweet-crumbs", 2)).toBe("/store/sweet-crumbs?page=2");
  });

  it("encodes the slug", () => {
    expect(storeHref("a b/c")).toBe("/store/a%20b%2Fc");
  });
});
