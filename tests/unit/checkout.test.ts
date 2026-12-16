import { describe, expect, it } from "vitest";
import { buildCart, type CartProduct } from "@/server/domain/cart";
import { checkoutProblem, nextOrderNumber, orderDatePart, orderDraft } from "@/server/domain/checkout";

// Checkout rules and order numbers (US-14, FR-ORD-03, BR-03).
type P = CartProduct & { name: string };
const product = (id: string, merchantId: string, priceCentavos: number, stock: number): P => ({
  id,
  name: `Product ${id}`,
  merchantId,
  priceCentavos,
  stock,
  merchant: { storeName: `Store ${merchantId}` },
});
const latte = product("latte", "brew", 16_500, 20);
const cake = product("cake", "crumbs", 95_000, 5);
const gone = product("gone", "crumbs", 10_000, 0);

describe("orderDatePart", () => {
  it("uses the date in the Philippines", () => {
    expect(orderDatePart(new Date("2026-12-18T03:00:00Z"))).toBe("20261218");
    // 16:30 UTC is already 00:30 the next day in Manila (UTC+8).
    expect(orderDatePart(new Date("2026-12-17T16:30:00Z"))).toBe("20261218");
    expect(orderDatePart(new Date("2026-12-17T15:59:00Z"))).toBe("20261217");
  });
});

describe("nextOrderNumber", () => {
  it("starts each day at 0001", () => {
    expect(nextOrderNumber("20261218", null)).toBe("JCB-20261218-0001");
    expect(nextOrderNumber("20261218", "JCB-20261217-0042")).toBe("JCB-20261218-0001");
  });

  it("counts up from the highest number of the day", () => {
    expect(nextOrderNumber("20261218", "JCB-20261218-0001")).toBe("JCB-20261218-0002");
    expect(nextOrderNumber("20261218", "JCB-20261218-0999")).toBe("JCB-20261218-1000");
    expect(nextOrderNumber("20261218", "JCB-20261218-9999")).toBe("JCB-20261218-10000");
  });
});

describe("checkoutProblem", () => {
  const cart = (lines: { productId: string; qty: number }[]) => buildCart(lines, [latte, cake, gone]);

  it("allows a cart with items in stock", () => {
    expect(checkoutProblem(cart([{ productId: "latte", qty: 1 }]), null)).toBeNull();
  });

  it("refuses an empty cart, also one whose products are all gone", () => {
    expect(checkoutProblem(cart([]), null)).toBe("empty");
    expect(checkoutProblem(cart([{ productId: "hidden", qty: 1 }]), null)).toBe("empty");
  });

  it("refuses a cart with an out-of-stock item", () => {
    const c = cart([
      { productId: "latte", qty: 1 },
      { productId: "gone", qty: 1 },
    ]);
    expect(checkoutProblem(c, null)).toBe("out-of-stock");
  });

  it("refuses a merchant buying their own products (BR-03)", () => {
    const c = cart([
      { productId: "latte", qty: 1 },
      { productId: "cake", qty: 1 },
    ]);
    expect(checkoutProblem(c, "crumbs")).toBe("own-products");
    expect(checkoutProblem(c, "another-store")).toBeNull();
  });
});

describe("orderDraft", () => {
  it("makes one merchant order per merchant with the items as they are now", () => {
    const c = buildCart(
      [
        { productId: "latte", qty: 2 },
        { productId: "cake", qty: 9 }, // lowered to the stock: 5
      ],
      [latte, cake],
    );
    expect(orderDraft(c)).toEqual({
      totalCentavos: 33_000 + 475_000,
      merchantOrders: [
        {
          merchantId: "brew",
          subtotalCentavos: 33_000,
          items: [
            {
              productId: "latte",
              productName: "Product latte",
              unitPriceCentavos: 16_500,
              quantity: 2,
              lineTotalCentavos: 33_000,
            },
          ],
        },
        {
          merchantId: "crumbs",
          subtotalCentavos: 475_000,
          items: [
            {
              productId: "cake",
              productName: "Product cake",
              unitPriceCentavos: 95_000,
              quantity: 5,
              lineTotalCentavos: 475_000,
            },
          ],
        },
      ],
    });
  });
});
