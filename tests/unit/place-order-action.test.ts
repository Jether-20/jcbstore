import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCart, type CartProduct } from "@/server/domain/cart";

// placeOrderAction (US-14) with the session, cart, database and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  getCart: vi.fn(),
  findMerchant: vi.fn(),
  createPendingOrder: vi.fn(),
  startPayment: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/cart", () => ({ getCart: mocks.getCart }));
vi.mock("@/lib/db", () => ({ prisma: { merchantProfile: { findUnique: mocks.findMerchant } } }));
vi.mock("@/server/services/orders", () => ({ createPendingOrder: mocks.createPendingOrder }));
vi.mock("@/server/services/payments", () => ({ startPayment: mocks.startPayment }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { placeOrderAction } = await import("@/app/checkout/actions");

type P = CartProduct & { name: string };
const latte: P = {
  id: "latte",
  name: "Iced Spanish Latte",
  merchantId: "brew",
  priceCentavos: 16_500,
  stock: 20,
  merchant: { storeName: "Brew Haven Coffee" },
};
const cartOf = (qty: number, stock = 20) => buildCart([{ productId: "latte", qty }], [{ ...latte, stock }]);

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}
const valid = {
  shippingName: "Juan Dela Cruz",
  shippingAddress: "123 Rizal St., Brgy. Lahug, Cebu City",
  shippingPhone: "0917 123 4567",
  expectedTotal: "33000",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.getCart.mockResolvedValue(cartOf(2));
  mocks.findMerchant.mockResolvedValue(null);
  mocks.createPendingOrder.mockResolvedValue({
    id: "order-1",
    orderNumber: "JCB-20261216-0001",
    totalCentavos: 33_000,
  });
  mocks.startPayment.mockResolvedValue("/checkout/pay/sim_x");
});

describe("placeOrderAction", () => {
  it("creates a pending order from the server's cart and opens the GCash payment", async () => {
    await expect(placeOrderAction(undefined, form(valid))).rejects.toThrow("REDIRECT:/checkout/pay/sim_x");
    expect(mocks.startPayment).toHaveBeenCalledWith({
      id: "order-1",
      orderNumber: "JCB-20261216-0001",
      totalCentavos: 33_000,
    });
    expect(mocks.createPendingOrder).toHaveBeenCalledWith(
      "user-1",
      {
        shippingName: "Juan Dela Cruz",
        shippingAddress: "123 Rizal St., Brgy. Lahug, Cebu City",
        shippingPhone: "09171234567",
      },
      expect.objectContaining({ totalCentavos: 33_000 }),
    );
  });

  it("shows field errors and keeps what was typed", async () => {
    const state = await placeOrderAction(undefined, form({ ...valid, shippingPhone: "123" }));
    expect(state?.fieldErrors?.shippingPhone).toMatch(/mobile number/);
    expect(state?.values?.shippingName).toBe("Juan Dela Cruz");
    expect(mocks.createPendingOrder).not.toHaveBeenCalled();
  });

  it("refuses a tampered form", async () => {
    const state = await placeOrderAction(undefined, form({ ...valid, totalCentavos: "1" }));
    expect(state?.formError).toBe("Could not place your order. Please try again.");
    expect(mocks.createPendingOrder).not.toHaveBeenCalled();
  });

  it("refuses when the total changed since the page was opened", async () => {
    mocks.getCart.mockResolvedValue(cartOf(3));
    const state = await placeOrderAction(undefined, form(valid));
    expect(state?.formError).toMatch(/cart changed/);
    expect(mocks.createPendingOrder).not.toHaveBeenCalled();
  });

  it("refuses an empty cart, out-of-stock items and the merchant's own products", async () => {
    mocks.getCart.mockResolvedValue(buildCart([], []));
    expect((await placeOrderAction(undefined, form(valid)))?.formError).toBe("Your cart is empty.");

    mocks.getCart.mockResolvedValue(cartOf(2, 0));
    expect((await placeOrderAction(undefined, form(valid)))?.formError).toMatch(/out of stock/);

    mocks.getCart.mockResolvedValue(cartOf(2));
    mocks.findMerchant.mockResolvedValue({ id: "brew" });
    expect((await placeOrderAction(undefined, form(valid)))?.formError).toMatch(/your own store/);
    expect(mocks.createPendingOrder).not.toHaveBeenCalled();
  });

  it("shows a retry message when saving fails", async () => {
    mocks.createPendingOrder.mockRejectedValue(new Error("db down"));
    expect((await placeOrderAction(undefined, form(valid)))?.formError).toBe(
      "Could not place your order. Please try again.",
    );
  });

  it("says so when the payment cannot be opened", async () => {
    mocks.startPayment.mockRejectedValue(new Error("provider down"));
    expect((await placeOrderAction(undefined, form(valid)))?.formError).toBe(
      "Could not open the GCash payment. Please try again.",
    );
  });
});
