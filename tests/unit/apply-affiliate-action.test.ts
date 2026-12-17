import { beforeEach, describe, expect, it, vi } from "vitest";

// applyAsAffiliateAction (US-20) with the session guard, Prisma and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/db", () => ({
  prisma: { affiliateProfile: { findUnique: mocks.findUnique, create: mocks.create, updateMany: mocks.updateMany } },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { applyAsAffiliateAction } = await import("@/app/account/become-affiliate/actions");

const PAGE = "/account/become-affiliate";
const VALID = {
  promotionNote: "I share coffee finds on my Facebook page.",
  gcashNumber: "0917 123 4567",
  acceptRules: "on",
};
const SAVED = { promotionNote: "I share coffee finds on my Facebook page.", gcashNumber: "09171234567" };
const prismaError = (code: string) => Object.assign(new Error(code), { code });

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1", role: "CUSTOMER" });
  mocks.findUnique.mockResolvedValue(null);
  mocks.create.mockResolvedValue({});
  mocks.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("applyAsAffiliateAction", () => {
  it("does nothing without a session (the guard redirects to login)", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(applyAsAffiliateAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:/login");
    expect(mocks.requireUser).toHaveBeenCalledWith(PAGE);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("creates a PENDING application for the session user only, then shows the status", async () => {
    await expect(applyAsAffiliateAction(undefined, form(VALID))).rejects.toThrow(`REDIRECT:${PAGE}`);
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { userId: "user-1" }, select: { status: true } });
    expect(mocks.create).toHaveBeenCalledWith({ data: { ...SAVED, userId: "user-1", status: "PENDING" } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account");
  });

  it("refuses an admin", async () => {
    mocks.requireUser.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    const result = await applyAsAffiliateAction(undefined, form(VALID));
    expect(result?.formError).toBe("Admin accounts cannot apply as affiliates.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(["PENDING", "APPROVED", "SUSPENDED"])("writes nothing when the profile is %s", async (status) => {
    mocks.findUnique.mockResolvedValue({ status });
    await expect(applyAsAffiliateAction(undefined, form(VALID))).rejects.toThrow(`REDIRECT:${PAGE}`);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("applies again after a rejection on the same row, clearing the reason", async () => {
    mocks.findUnique.mockResolvedValue({ status: "REJECTED" });
    await expect(applyAsAffiliateAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", status: "REJECTED" },
      data: {
        ...SAVED,
        status: "PENDING",
        rejectionReason: null,
        approvedAt: null,
        reviewedById: null,
        reviewedAt: null,
      },
    });
  });

  it("returns field errors and keeps the typed values", async () => {
    const result = await applyAsAffiliateAction(undefined, form({ promotionNote: "short", gcashNumber: "123" }));
    expect(result).toEqual({
      fieldErrors: {
        promotionNote: "Use at least 20 characters.",
        gcashNumber: "Enter a mobile number like 0917 123 4567.",
        acceptRules: "Accept the program rules to apply.",
      },
      values: { promotionNote: "short", gcashNumber: "123", acceptRules: false },
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("refuses a status, code or user id sent by the form", async () => {
    const result = await applyAsAffiliateAction(
      undefined,
      form({ ...VALID, status: "APPROVED", code: "MARIA01", userId: "user-2" }),
    );
    expect(result?.formError).toBe("Could not send your application. Please try again.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("treats a double submit as done: the first request already created the application", async () => {
    mocks.create.mockRejectedValue(prismaError("P2002"));
    await expect(applyAsAffiliateAction(undefined, form(VALID))).rejects.toThrow(`REDIRECT:${PAGE}`);
  });

  it("shows a retry message when the database fails", async () => {
    mocks.create.mockRejectedValue(new Error("db down"));
    const result = await applyAsAffiliateAction(undefined, form(VALID));
    expect(result?.formError).toBe("Could not send your application. Please try again.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
