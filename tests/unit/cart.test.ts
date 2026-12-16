import { describe, expect, it } from "vitest";
import { buildCart, quantityToSet, type CartProduct } from "@/server/domain/cart";

// buildCart and quantityToSet (US-13, FR-CART-01–04).
function product(id: string, merchantId: string, priceCentavos: number, stock: number): CartProduct {
  return { id, merchantId, priceCentavos, stock, merchant: { storeName: `Store ${merchantId}` } };
}

const latte = product("latte", "brew", 16_500, 20);
const beans = product("beans", "brew", 45_000, 2);
const cake = product("cake", "crumbs", 95_000, 5);

describe("buildCart", () => {
  it("groups items by merchant with a subtotal each and a grand total", () => {
    const cart = buildCart(
      [
        { productId: "latte", qty: 2 },
        { productId: "cake", qty: 1 },
        { productId: "beans", qty: 1 },
      ],
      [cake, beans, latte],
    );
    expect(cart.groups.map((g) => [g.storeName, g.items.map((i) => i.product.id), g.subtotalCentavos])).toEqual([
      ["Store brew", ["latte", "beans"], 2 * 16_500 + 45_000],
      ["Store crumbs", ["cake"], 95_000],
    ]);
    expect(cart.totalCentavos).toBe(78_000 + 95_000);
    expect(cart.count).toBe(4);
    expect(cart.missing).toBe(0);
  });

  it("uses the database price, never a stored one", () => {
    const cart = buildCart([{ productId: "latte", qty: 1, priceCentavos: 1 } as never], [latte]);
    expect(cart.totalCentavos).toBe(16_500);
  });

  it("lowers a quantity above the stock and marks it", () => {
    const [item] = buildCart([{ productId: "beans", qty: 5 }], [beans]).groups[0].items;
    expect(item).toMatchObject({ qty: 2, lineTotalCentavos: 90_000, lowered: true });
  });

  it("caps a quantity at 10", () => {
    const big = product("big", "brew", 100, 500);
    expect(buildCart([{ productId: "big", qty: 12 }], [big]).count).toBe(10);
  });

  it("lists an out-of-stock item but counts nothing for it", () => {
    const soldOut = product("gone", "brew", 16_500, 0);
    const cart = buildCart(
      [
        { productId: "gone", qty: 3 },
        { productId: "latte", qty: 1 },
      ],
      [soldOut, latte],
    );
    expect(cart.groups[0].items[0]).toMatchObject({ qty: 0, lineTotalCentavos: 0, lowered: false });
    expect(cart.totalCentavos).toBe(16_500);
    expect(cart.count).toBe(1);
  });

  it("leaves out products that are hidden or gone and counts them", () => {
    const cart = buildCart(
      [
        { productId: "hidden", qty: 1 },
        { productId: "cake", qty: 1 },
      ],
      [cake],
    );
    expect(cart.groups).toHaveLength(1);
    expect(cart.missing).toBe(1);
  });

  it("is empty for an empty cart", () => {
    expect(buildCart([], [])).toEqual({ groups: [], totalCentavos: 0, count: 0, missing: 0 });
  });
});

describe("quantityToSet", () => {
  it("keeps a quantity within the stock and 10", () => {
    expect(quantityToSet(3, 5)).toBe(3);
    expect(quantityToSet("4", 5)).toBe(4);
    expect(quantityToSet(8, 5)).toBe(5);
    expect(quantityToSet(15, 99)).toBe(10);
  });

  it("returns 0 to remove, and 0 when out of stock", () => {
    expect(quantityToSet(0, 5)).toBe(0);
    expect(quantityToSet(2, 0)).toBe(0);
  });

  it("ignores anything that is not a whole number of at least 0", () => {
    for (const bad of [-1, 1.5, "", " ", "abc", null, undefined, Number.NaN, "2.5"]) {
      expect(quantityToSet(bad, 5)).toBeNull();
    }
  });
});
