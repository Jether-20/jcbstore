import { beforeEach, describe, expect, it, vi } from "vitest";

// reviewMerchantAction (US-07) with the admin guard, Prisma and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/db", () => ({
  prisma: { merchantProfile: { findUnique: mocks.findUnique, updateMany: mocks.updateMany } },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { reviewMerchantAction } = await import("@/app/admin/merchants/actions");

const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const SEEN = "2026-12-13T10:00:00.123Z";
const SEEN_RANGE = { gte: new Date(SEEN), lt: new Date("2026-12-13T10:00:00.124Z") };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ id: ID, seen: SEEN, ...fields })) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date("2026-12-13T12:00:00Z"), toFake: ["Date"] });
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
  mocks.findUnique.mockResolvedValue({ userId: "owner-1" });
  mocks.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const NOW = new Date("2026-12-13T12:00:00Z");

describe("reviewMerchantAction", () => {
  it("does nothing for a guest or a customer (the guard redirects)", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT:/"));
    await expect(reviewMerchantAction(undefined, form({ action: "approve" }))).rejects.toThrow("REDIRECT:/");
    expect(mocks.requireAdmin).toHaveBeenCalledWith("/admin/merchants");
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("approves only a PENDING profile the admin saw, without touching the user's role", async () => {
    const result = await reviewMerchantAction(undefined, form({ action: "approve" }));
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: "PENDING", updatedAt: SEEN_RANGE },
      data: { status: "APPROVED", rejectionReason: null, reviewedById: "admin-1", reviewedAt: NOW, approvedAt: NOW },
    });
    expect(result).toEqual({ savedAt: expect.any(Number), message: "Merchant approved." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/become-merchant");
  });

  it("rejects a PENDING profile with the cleaned reason", async () => {
    await reviewMerchantAction(undefined, form({ action: "reject", reason: "  Add a clearer   description. " }));
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: "PENDING", updatedAt: SEEN_RANGE },
      data: {
        status: "REJECTED",
        rejectionReason: "Add a clearer description.",
        reviewedById: "admin-1",
        reviewedAt: NOW,
      },
    });
  });

  it("suspends an APPROVED merchant and reactivates a SUSPENDED one", async () => {
    await reviewMerchantAction(undefined, form({ action: "suspend", reason: "Many complaints from buyers." }));
    expect(mocks.updateMany).toHaveBeenLastCalledWith({
      where: { id: ID, status: "APPROVED", updatedAt: SEEN_RANGE },
      data: expect.objectContaining({ status: "SUSPENDED", rejectionReason: "Many complaints from buyers." }),
    });

    await reviewMerchantAction(undefined, form({ action: "reactivate" }));
    const call = mocks.updateMany.mock.lastCall![0];
    expect(call.where.status).toBe("SUSPENDED");
    expect(call.data).toEqual({ status: "APPROVED", rejectionReason: null, reviewedById: "admin-1", reviewedAt: NOW });
  });

  it("needs a reason to reject and keeps what was typed", async () => {
    const result = await reviewMerchantAction(undefined, form({ action: "reject", reason: "short" }));
    expect(result).toEqual({ reasonError: "Use at least 10 characters.", reason: "short" });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a tampered form", async () => {
    const result = await reviewMerchantAction(undefined, form({ action: "approve", status: "APPROVED" }));
    expect(result?.formError).toBe("Could not save. Please try again.");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("refuses an admin reviewing their own store", async () => {
    mocks.findUnique.mockResolvedValue({ userId: "admin-1" });
    const result = await reviewMerchantAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe("You cannot review your own application.");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("says when the application no longer exists", async () => {
    mocks.findUnique.mockResolvedValue(null);
    const result = await reviewMerchantAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe("This application no longer exists. Refresh the page.");
  });

  it("tells the second admin that another admin already decided", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    mocks.findUnique.mockResolvedValueOnce({ userId: "owner-1" }).mockResolvedValueOnce({ status: "APPROVED" });
    const result = await reviewMerchantAction(undefined, form({ action: "reject", reason: "Store name is unclear." }));
    expect(result?.formError).toBe("This merchant is already approved. Another admin may have handled it.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("asks for a fresh look when the application changed since it was opened", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    mocks.findUnique.mockResolvedValueOnce({ userId: "owner-1" }).mockResolvedValueOnce({ status: "PENDING" });
    const result = await reviewMerchantAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe(
      "This application changed since you opened it. Refresh the page and review it again.",
    );
  });

  it("shows a retry message when the database fails", async () => {
    mocks.updateMany.mockRejectedValue(new Error("db down"));
    const result = await reviewMerchantAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe("Could not save. Please try again.");
  });
});
