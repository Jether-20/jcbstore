import { beforeEach, describe, expect, it, vi } from "vitest";

// reviewAffiliateAction (US-21) with the admin guard, Prisma and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  updateMany: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/db", () => ({
  prisma: {
    affiliateProfile: { findUnique: mocks.findUnique, updateMany: mocks.updateMany },
    $queryRaw: mocks.findMany,
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { reviewAffiliateAction } = await import("@/app/admin/affiliates/actions");

const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const SEEN = "2026-12-17T10:00:00.123Z";
const SEEN_RANGE = { gte: new Date(SEEN), lt: new Date("2026-12-17T10:00:00.124Z") };
const NOW = new Date("2026-12-17T12:00:00Z");
const PROFILE = { userId: "owner-1", code: null, user: { firstName: "María" } };
const prismaError = (code: string) => Object.assign(new Error(code), { code });

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ id: ID, seen: SEEN, ...fields })) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
  mocks.findUnique.mockResolvedValue(PROFILE);
  mocks.findMany.mockResolvedValue([]);
  mocks.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("reviewAffiliateAction", () => {
  it("does nothing for a guest or a customer (the guard redirects)", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT:/"));
    await expect(reviewAffiliateAction(undefined, form({ action: "approve" }))).rejects.toThrow("REDIRECT:/");
    expect(mocks.requireAdmin).toHaveBeenCalledWith("/admin/affiliates");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("approves a PENDING profile the admin saw and gives the lowest free code", async () => {
    mocks.findMany.mockResolvedValue([{ code: "MARIA01" }, { code: "MARIA03" }]);
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    // Tagged template: the pattern is a parameter, not part of the SQL text.
    expect(mocks.findMany.mock.calls[0].slice(1)).toEqual(["^MARIA[0-9]+$"]);
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: "PENDING", updatedAt: SEEN_RANGE },
      data: {
        status: "APPROVED",
        rejectionReason: null,
        reviewedById: "admin-1",
        reviewedAt: NOW,
        approvedAt: NOW,
        code: "MARIA02",
      },
    });
    expect(result).toEqual({ savedAt: expect.any(Number), message: "Affiliate approved." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/become-affiliate");
  });

  it("tries the next code when another approval took the same one", async () => {
    mocks.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ code: "MARIA01" }]);
    mocks.updateMany.mockRejectedValueOnce(prismaError("P2002")).mockResolvedValueOnce({ count: 1 });
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    expect(mocks.updateMany).toHaveBeenCalledTimes(2);
    expect(mocks.updateMany.mock.lastCall![0].data.code).toBe("MARIA02");
    expect(result?.message).toBe("Affiliate approved.");
  });

  it("gives up after three clashes", async () => {
    mocks.updateMany.mockRejectedValue(prismaError("P2002"));
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    expect(mocks.updateMany).toHaveBeenCalledTimes(3);
    expect(result?.formError).toBe("Could not save. Please try again.");
  });

  it("rejects a PENDING profile with the cleaned reason and no code", async () => {
    await reviewAffiliateAction(undefined, form({ action: "reject", reason: "  Add the link to   your page. " }));
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: "PENDING", updatedAt: SEEN_RANGE },
      data: {
        status: "REJECTED",
        rejectionReason: "Add the link to your page.",
        reviewedById: "admin-1",
        reviewedAt: NOW,
      },
    });
  });

  it("suspends an APPROVED affiliate, and reactivating keeps the code", async () => {
    mocks.findUnique.mockResolvedValue({ ...PROFILE, code: "MARIA01" });
    await reviewAffiliateAction(undefined, form({ action: "suspend", reason: "Spam links in comments." }));
    expect(mocks.updateMany).toHaveBeenLastCalledWith({
      where: { id: ID, status: "APPROVED", updatedAt: SEEN_RANGE },
      data: expect.objectContaining({ status: "SUSPENDED", rejectionReason: "Spam links in comments." }),
    });

    await reviewAffiliateAction(undefined, form({ action: "reactivate" }));
    const call = mocks.updateMany.mock.lastCall![0];
    expect(call.where.status).toBe("SUSPENDED");
    expect(call.data).toEqual({ status: "APPROVED", rejectionReason: null, reviewedById: "admin-1", reviewedAt: NOW });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("needs a reason to reject and keeps what was typed", async () => {
    const result = await reviewAffiliateAction(undefined, form({ action: "reject", reason: "short" }));
    expect(result).toEqual({ reasonError: "Use at least 10 characters.", reason: "short" });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a tampered form, e.g. a code sent by the browser", async () => {
    const result = await reviewAffiliateAction(undefined, form({ action: "approve", code: "VIP01" }));
    expect(result?.formError).toBe("Could not save. Please try again.");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("refuses an admin reviewing their own application", async () => {
    mocks.findUnique.mockResolvedValue({ ...PROFILE, userId: "admin-1" });
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe("You cannot review your own application.");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("says when the application no longer exists", async () => {
    mocks.findUnique.mockResolvedValue(null);
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe("This application no longer exists. Refresh the page.");
  });

  it("tells the second admin that another admin already decided", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    mocks.findUnique.mockResolvedValueOnce(PROFILE).mockResolvedValueOnce({ status: "APPROVED" });
    const result = await reviewAffiliateAction(undefined, form({ action: "reject", reason: "Page link is missing." }));
    expect(result?.formError).toBe("This affiliate is already approved. Another admin may have handled it.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("asks for a fresh look when the application changed since it was opened", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    mocks.findUnique.mockResolvedValueOnce(PROFILE).mockResolvedValueOnce({ status: "PENDING" });
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe(
      "This application changed since you opened it. Refresh the page and review it again.",
    );
  });

  it("shows a retry message when the database fails", async () => {
    mocks.updateMany.mockRejectedValue(new Error("db down"));
    const result = await reviewAffiliateAction(undefined, form({ action: "approve" }));
    expect(result?.formError).toBe("Could not save. Please try again.");
  });
});
