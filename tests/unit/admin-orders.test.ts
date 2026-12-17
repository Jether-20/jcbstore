import { beforeEach, describe, expect, it, vi } from "vitest";

// US-39: markDeliveredByAdmin and markDeliveredAction with the database, session and cache mocked.
const mocks = vi.hoisted(() => ({
  updateMany: vi.fn(),
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { merchantOrder: { updateMany: mocks.updateMany } } }));
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { markDeliveredByAdmin } = await import("@/server/services/admin-orders");
const { markDeliveredAction } = await import("@/app/admin/orders/actions");

const ID = "019b1d2e-3f40-7a00-8000-000000000001";
const NOW = new Date("2026-12-19T03:00:00Z");
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
});

describe("markDeliveredByAdmin (US-39)", () => {
  it("delivers only a SHIPPED merchant order of a PAID order, without the merchant's 24-hour wait", async () => {
    expect(await markDeliveredByAdmin(ID, NOW)).toBe(true);
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: "SHIPPED", order: { status: "PAID" } },
      data: { status: "DELIVERED", deliveredAt: NOW },
    });
  });

  it("changes nothing for any other status or a refunded order", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect(await markDeliveredByAdmin(ID, NOW)).toBe(false);
  });
});

describe("markDeliveredAction (US-39)", () => {
  it("lets an admin mark a merchant order delivered", async () => {
    expect(await markDeliveredAction(undefined, form({ id: ID }))).toEqual({
      ok: true,
      message: "Marked as delivered. The return window starts now.",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/orders", "layout");
  });

  it("checks the admin before anything else", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(markDeliveredAction(undefined, form({ id: ID }))).rejects.toThrow("REDIRECT");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("refuses tampered fields and says when the order moved on", async () => {
    expect(await markDeliveredAction(undefined, form({ id: "x" }))).toEqual({ error: expect.any(String) });
    expect(await markDeliveredAction(undefined, form({ id: ID, status: "DELIVERED" }))).toEqual({
      error: expect.any(String),
    });
    expect(mocks.updateMany).not.toHaveBeenCalled();
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect(await markDeliveredAction(undefined, form({ id: ID }))).toEqual({
      error: expect.stringContaining("changed"),
    });
  });
});
