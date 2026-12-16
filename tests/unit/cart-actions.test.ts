import { beforeEach, describe, expect, it, vi } from "vitest";

// Cart actions (US-12, US-13) with the cart store, product lookup and Next.js cache mocked.
const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const OTHER = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c4";

const mocks = vi.hoisted(() => ({
  lines: vi.fn(),
  set: vi.fn(),
  getProductsByIds: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/cart", () => ({ getCartStore: async () => ({ lines: mocks.lines, set: mocks.set }) }));
vi.mock("@/lib/products", () => ({ getProductsByIds: mocks.getProductsByIds }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { addToCart, updateCartQuantity, removeFromCart } = await import("@/lib/actions");
const { MAX_CART_LINES } = await import("@/server/domain/cart");

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lines.mockResolvedValue([]);
  mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 5 }]);
});

describe("addToCart (US-12)", () => {
  it("adds the chosen quantity", async () => {
    expect(await addToCart(null, form({ productId: ID, qty: "3" }))).toEqual({ ok: true, quantity: 3, capped: false });
    expect(mocks.set).toHaveBeenCalledWith(ID, 3);
  });

  it("never puts more than the stock in the cart", async () => {
    mocks.lines.mockResolvedValue([{ productId: ID, qty: 4 }]);
    expect(await addToCart(null, form({ productId: ID, qty: "3" }))).toEqual({ ok: true, quantity: 5, capped: true });
    expect(mocks.set).toHaveBeenCalledWith(ID, 5);
  });

  it("caps at 10 per product and says so", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 50 }]);
    mocks.lines.mockResolvedValue([{ productId: ID, qty: 9 }]);
    expect(await addToCart(null, form({ productId: ID, qty: "2" }))).toEqual({ ok: true, quantity: 10, capped: true });
  });

  it("lowers the cart and does not call it added when the stock dropped", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 3 }]);
    mocks.lines.mockResolvedValue([{ productId: ID, qty: 8 }]);
    expect(await addToCart(null, form({ productId: ID, qty: "1" }))).toEqual({
      ok: false,
      message: "Only 3 left in stock. Your cart now has 3.",
    });
    expect(mocks.set).toHaveBeenCalledWith(ID, 3);
  });

  it("says so when the cart already holds the most it can", async () => {
    mocks.lines.mockResolvedValue([{ productId: ID, qty: 5 }]);
    const result = await addToCart(null, form({ productId: ID, qty: "1" }));
    expect(result.ok).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("refuses an out-of-stock product", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 0 }]);
    expect(await addToCart(null, form({ productId: ID }))).toEqual({
      ok: false,
      message: "This product is out of stock.",
    });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("refuses a hidden or unknown product", async () => {
    mocks.getProductsByIds.mockResolvedValue([]);
    expect((await addToCart(null, form({ productId: ID }))).ok).toBe(false);
    expect((await addToCart(null, form({ productId: "not-an-id" }))).ok).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it(`refuses a new product when the cart already has ${MAX_CART_LINES} products`, async () => {
    mocks.lines.mockResolvedValue(Array.from({ length: MAX_CART_LINES }, () => ({ productId: OTHER, qty: 1 })));
    expect(await addToCart(null, form({ productId: ID }))).toEqual({
      ok: false,
      message: `Your cart can hold up to ${MAX_CART_LINES} different products.`,
    });
    expect(mocks.set).not.toHaveBeenCalled();
  });
});

describe("updateCartQuantity (US-13)", () => {
  beforeEach(() => mocks.lines.mockResolvedValue([{ productId: ID, qty: 2 }]));

  it("sets the new quantity", async () => {
    expect(await updateCartQuantity(ID, 3)).toEqual({ ok: true, quantity: 3, capped: false });
    expect(mocks.set).toHaveBeenCalledWith(ID, 3);
    expect(mocks.revalidatePath).toHaveBeenCalled();
  });

  it("never goes above the stock", async () => {
    expect(await updateCartQuantity(ID, 9)).toEqual({ ok: true, quantity: 5, capped: true });
    expect(mocks.set).toHaveBeenCalledWith(ID, 5);
  });

  it("removes the item at 0", async () => {
    expect(await removeFromCart(ID)).toEqual({ ok: true, quantity: 0, capped: false });
    expect(mocks.set).toHaveBeenCalledWith(ID, 0);
  });

  it("lets a product that went out of stock or was hidden be removed, but not raised", async () => {
    mocks.getProductsByIds.mockResolvedValue([{ id: ID, stock: 0 }]);
    expect(await updateCartQuantity(ID, 3)).toEqual({ ok: false, message: "This product is out of stock." });
    mocks.getProductsByIds.mockResolvedValue([]);
    expect(await updateCartQuantity(ID, 3)).toEqual({ ok: false, message: "This product is no longer available." });
    expect(mocks.set).not.toHaveBeenCalled();
    expect((await removeFromCart(ID)).ok).toBe(true);
    expect(mocks.set).toHaveBeenCalledWith(ID, 0);
  });

  it("ignores a product that is not in the cart, a bad id or a bad quantity", async () => {
    expect((await updateCartQuantity(OTHER, 1)).ok).toBe(false);
    expect((await updateCartQuantity("not-an-id", 1)).ok).toBe(false);
    expect(await updateCartQuantity(ID, 1.5)).toEqual({ ok: false, message: "Enter a whole number." });
    expect(await updateCartQuantity(ID, -1)).toEqual({ ok: false, message: "Enter a whole number." });
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
