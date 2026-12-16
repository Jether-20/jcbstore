import { describe, expect, it } from "vitest";
import { allowsTypos, MAX_SEARCH_WORDS, searchWords, SEARCH_WEIGHTS } from "@/server/domain/search";

// Matching rules of smart search (US-11b). Ranking against real data is in tests/e2e/search.spec.ts.
describe("searchWords", () => {
  it("splits a search into lower-case words, each once, in the order typed", () => {
    expect(searchWords("Ceramic  MUG ceramic")).toEqual(["ceramic", "mug"]);
    expect(searchWords("mug ceramic")).toEqual(["mug", "ceramic"]);
  });

  it("keeps symbols as part of a word", () => {
    expect(searchWords("50% off_")).toEqual(["50%", "off_"]);
  });

  it("uses at most 8 words", () => {
    expect(searchWords("a b c d e f g h i j")).toHaveLength(MAX_SEARCH_WORDS);
  });

  it("has no words for a blank search", () => {
    expect(searchWords("   ")).toEqual([]);
  });
});

describe("allowsTypos", () => {
  it("allows typos only in words of 4 or more letters", () => {
    expect(allowsTypos("mug")).toBe(false);
    expect(allowsTypos("lether")).toBe(true);
    expect(allowsTypos("kape")).toBe(true);
  });

  it("counts letters, not bytes", () => {
    expect(allowsTypos("ñañ")).toBe(false);
  });
});

describe("SEARCH_WEIGHTS", () => {
  it("counts the product name most and the description least", () => {
    const { name, category, store, description } = SEARCH_WEIGHTS;
    expect(name).toBeGreaterThan(Math.max(category, store));
    expect(Math.min(category, store)).toBeGreaterThan(description);
  });
});
