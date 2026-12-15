import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_PER_PRODUCT, maxQuantity, quantityAfterAdd } from "@/server/domain/cart-quantity";

describe("maxQuantity (US-12)", () => {
  it.each([
    [0, 0],
    [1, 1],
    [7, 7],
    [10, 10],
    [45, MAX_QUANTITY_PER_PRODUCT],
    [-3, 0],
  ])("stock %i → at most %i", (stock, max) => {
    expect(maxQuantity(stock)).toBe(max);
  });
});

describe("quantityAfterAdd (US-12)", () => {
  it("adds the requested units", () => {
    expect(quantityAfterAdd(0, "3", 20)).toBe(3);
    expect(quantityAfterAdd(2, 3, 20)).toBe(5);
  });

  it("never goes above the stock or 10", () => {
    expect(quantityAfterAdd(0, "5", 3)).toBe(3);
    expect(quantityAfterAdd(8, "5", 50)).toBe(10);
    expect(quantityAfterAdd(3, "1", 3)).toBe(3);
  });

  it.each(["0", "-2", "1.5", "abc", "", null, undefined])("treats %j as 1", (raw) => {
    expect(quantityAfterAdd(0, raw, 20)).toBe(1);
  });
});
