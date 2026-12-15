import { describe, expect, it } from "vitest";
import { PRODUCTS_PER_PAGE, pageLinks, resolvePage, totalPages } from "@/server/domain/pagination";

describe("totalPages (US-10)", () => {
  it.each([
    [0, 1],
    [1, 1],
    [12, 1],
    [13, 2],
    [45, 4],
  ])("%i products → %i pages", (items, pages) => {
    expect(totalPages(items, PRODUCTS_PER_PAGE)).toBe(pages);
  });
});

describe("resolvePage (US-10)", () => {
  it("shows page 1 when there is no page parameter", () => {
    expect(resolvePage(undefined, 4)).toEqual({ page: 1 });
  });

  it("shows a page within range", () => {
    expect(resolvePage("1", 4)).toEqual({ page: 1 });
    expect(resolvePage("4", 4)).toEqual({ page: 4 });
  });

  it.each(["abc", "0", "-1", "", "1.5", "1.0", "02", " 2", "1e2"])("redirects %j to page 1", (raw) => {
    expect(resolvePage(raw, 4)).toEqual({ redirectTo: 1 });
  });

  it("redirects a repeated page parameter to page 1", () => {
    expect(resolvePage(["2", "3"], 4)).toEqual({ redirectTo: 1 });
  });

  it("redirects a page past the end to the last page", () => {
    expect(resolvePage("5", 4)).toEqual({ redirectTo: 4 });
    expect(resolvePage("99", 1)).toEqual({ redirectTo: 1 });
    expect(resolvePage("99999999999999999999", 4)).toEqual({ redirectTo: 4 });
  });
});

describe("pageLinks (US-10)", () => {
  it.each([
    [1, 1, [1]],
    [1, 2, [1, 2]],
    [2, 4, [1, 2, 3, 4]],
    [1, 4, [1, 2, 3, 4]],
    [4, 4, [1, 2, 3, 4]],
    [1, 5, [1, 2, "gap", 5]],
    [3, 5, [1, 2, 3, 4, 5]],
    [5, 10, [1, "gap", 4, 5, 6, "gap", 10]],
    [1, 10, [1, 2, "gap", 10]],
    [10, 10, [1, "gap", 9, 10]],
    [4, 10, [1, 2, 3, 4, 5, "gap", 10]],
  ] as const)("page %i of %i", (current, count, expected) => {
    expect(pageLinks(current, count)).toEqual(expected);
  });
});
