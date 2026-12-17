import { beforeEach, describe, expect, it, vi } from "vitest";

// advanceOrderAction (US-27) with the session, service and cache mocked.
const mocks = vi.hoisted(() => ({
  requireMerchant: vi.fn(),
  advance: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/auth/session", () => ({ requireMerchant: mocks.requireMerchant }));
vi.mock("@/server/services/merchant-orders", () => ({ advanceMerchantOrder: mocks.advance }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { advanceOrderAction } = await import("@/app/merchant/orders/actions");

const ID = "019b1d2e-3f40-7a00-8000-000000000001";
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireMerchant.mockResolvedValue({ merchant: { id: "m1" } });
  mocks.advance.mockResolvedValue("SHIPPED");
});

describe("advanceOrderAction", () => {
  it("advances the logged-in merchant's own order", async () => {
    expect(await advanceOrderAction(undefined, form({ id: ID, from: "TO_SHIP" }))).toEqual({
      ok: true,
      message: "Marked as shipped.",
    });
    expect(mocks.advance).toHaveBeenCalledWith("m1", ID, "TO_SHIP");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/merchant", "layout");
  });

  it("checks the merchant before anything else", async () => {
    mocks.requireMerchant.mockRejectedValue(new Error("REDIRECT"));
    await expect(advanceOrderAction(undefined, form({ id: ID, from: "TO_SHIP" }))).rejects.toThrow("REDIRECT");
    expect(mocks.advance).not.toHaveBeenCalled();
  });

  it("refuses tampered fields", async () => {
    const tampered: Record<string, string>[] = [
      { id: "not-a-uuid", from: "TO_SHIP" },
      { id: ID, from: "DELIVERED" },
      { id: ID, from: "TO_SHIP", merchantId: "m2" },
    ];
    for (const fields of tampered) {
      expect(await advanceOrderAction(undefined, form(fields))).toEqual({ error: expect.stringContaining("changed") });
    }
    expect(mocks.advance).not.toHaveBeenCalled();
  });

  it("says when the order already moved on", async () => {
    mocks.advance.mockResolvedValue(null);
    expect(await advanceOrderAction(undefined, form({ id: ID, from: "SHIPPED" }))).toEqual({
      error: expect.stringContaining("changed"),
    });
  });
});
