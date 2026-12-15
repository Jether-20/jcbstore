import { beforeEach, describe, expect, it, vi } from "vitest";

// addToCart (US-12) with the cookie cart, product lookup and Next.js cache mocked.
const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";

const mocks = vi.hoisted(() => ({
  readCart: vi.fn(),
  writeCart: vi.fn(),
  getProductsByIds: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/cart", () => ({ readCart: mocks.readCart, writeCart: mocks.writeCart }));
vi.mock("@/lib/products", () => ({ getProductsByIds: mocks.getProductsByIds }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { addToCart } = await import("@/lib/actions");

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readCart.mockResolvedValue([]);
  mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 5 }]);
});

describe("addToCart (US-12)", () => {
  it("adds the chosen quantity", async () => {
    expect(await addToCart(null, form({ productId: ID, qty: "3" }))).toEqual({ ok: true, quantity: 3, capped: false });
    expect(mocks.writeCart).toHaveBeenCalledWith([{ productId: ID, qty: 3 }]);
  });

  it("never puts more than the stock in the cart", async () => {
    mocks.readCart.mockResolvedValue([{ productId: ID, qty: 4 }]);
    expect(await addToCart(null, form({ productId: ID, qty: "3" }))).toEqual({ ok: true, quantity: 5, capped: true });
    expect(mocks.writeCart).toHaveBeenCalledWith([{ productId: ID, qty: 5 }]);
  });

  it("caps at 10 per product and says so", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 50 }]);
    mocks.readCart.mockResolvedValue([{ productId: ID, qty: 9 }]);
    expect(await addToCart(null, form({ productId: ID, qty: "2" }))).toEqual({ ok: true, quantity: 10, capped: true });
  });

  it("lowers the cart and does not call it added when the stock dropped", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 3 }]);
    mocks.readCart.mockResolvedValue([{ productId: ID, qty: 8 }]);
    expect(await addToCart(null, form({ productId: ID, qty: "1" }))).toEqual({
      ok: false,
      message: "Only 3 left in stock. Your cart now has 3.",
    });
    expect(mocks.writeCart).toHaveBeenCalledWith([{ productId: ID, qty: 3 }]);
  });

  it("says so when the cart already holds the most it can", async () => {
    mocks.readCart.mockResolvedValue([{ productId: ID, qty: 5 }]);
    const result = await addToCart(null, form({ productId: ID, qty: "1" }));
    expect(result.ok).toBe(false);
    expect(mocks.writeCart).not.toHaveBeenCalled();
  });

  it("refuses an out-of-stock product", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 0 }]);
    expect(await addToCart(null, form({ productId: ID }))).toEqual({
      ok: false,
      message: "This product is out of stock.",
    });
    expect(mocks.writeCart).not.toHaveBeenCalled();
  });

  it("refuses a hidden or unknown product", async () => {
    mocks.getProductsByIds.mockResolvedValue([]);
    expect((await addToCart(null, form({ productId: ID }))).ok).toBe(false);
    expect((await addToCart(null, form({ productId: "not-an-id" }))).ok).toBe(false);
    expect(mocks.writeCart).not.toHaveBeenCalled();
  });
});
