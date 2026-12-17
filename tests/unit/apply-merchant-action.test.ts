import { beforeEach, describe, expect, it, vi } from "vitest";

// applyAsMerchantAction (US-06) with the session guard, Prisma and Next.js mocked.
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
  prisma: { merchantProfile: { findUnique: mocks.findUnique, create: mocks.create, updateMany: mocks.updateMany } },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { applyAsMerchantAction } = await import("@/app/account/become-merchant/actions");

const VALID = {
  storeName: " Kape  Kalye ",
  description: "Specialty coffee from Benguet, roasted every week.",
  contactNumber: "0917 123 4567",
  gcashNumber: "",
  gcashSameAsContact: "on",
};
const SAVED = {
  storeName: "Kape Kalye",
  slug: "kape-kalye",
  description: "Specialty coffee from Benguet, roasted every week.",
  contactNumber: "09171234567",
  gcashNumber: "09171234567",
};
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

describe("applyAsMerchantAction", () => {
  it("does nothing without a session (the guard redirects to login)", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT:/login?next=%2Faccount%2Fbecome-merchant"));
    await expect(applyAsMerchantAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:/login");
    expect(mocks.requireUser).toHaveBeenCalledWith("/account/become-merchant");
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("creates a PENDING application for the session user only, then shows the status", async () => {
    await expect(applyAsMerchantAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:/account/become-merchant");
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { userId: "user-1" }, select: { status: true } });
    expect(mocks.create).toHaveBeenCalledWith({ data: { ...SAVED, userId: "user-1", status: "PENDING" } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account");
  });

  it("refuses an admin", async () => {
    mocks.requireUser.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    const result = await applyAsMerchantAction(undefined, form(VALID));
    expect(result?.formError).toBe("Admin accounts cannot apply as merchants.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(["PENDING", "APPROVED", "SUSPENDED"])("writes nothing when the profile is %s", async (status) => {
    mocks.findUnique.mockResolvedValue({ status });
    await expect(applyAsMerchantAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:/account/become-merchant");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("applies again after a rejection on the same row, clearing the reason", async () => {
    mocks.findUnique.mockResolvedValue({ status: "REJECTED" });
    await expect(applyAsMerchantAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:");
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
    const result = await applyAsMerchantAction(
      undefined,
      form({ storeName: "<b>", description: "short", contactNumber: "123", gcashNumber: "" }),
    );
    expect(result).toEqual({
      fieldErrors: {
        storeName: "Start with a letter or number. Use letters, numbers, spaces and & - ' , . ! only.",
        description: "Use at least 20 characters.",
        contactNumber: "Enter a mobile number like 0917 123 4567.",
      },
      values: {
        storeName: "<b>",
        description: "short",
        contactNumber: "123",
        gcashNumber: "",
        gcashSameAsContact: false,
      },
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("refuses a status or user id sent by the form", async () => {
    const result = await applyAsMerchantAction(undefined, form({ ...VALID, status: "APPROVED", userId: "user-2" }));
    expect(result?.formError).toBe("Could not send your application. Please try again.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("says the store name is taken when another store has it (any case)", async () => {
    mocks.create.mockRejectedValue(prismaError("P2002"));
    const result = await applyAsMerchantAction(undefined, form(VALID));
    expect(result?.fieldErrors).toEqual({ storeName: "This store name is already taken." });
    expect(result?.values?.storeName).toBe(" Kape  Kalye ");
  });

  it("treats a double submit as done: the first request already created the application", async () => {
    mocks.create.mockRejectedValue(prismaError("P2002"));
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ status: "PENDING" });
    await expect(applyAsMerchantAction(undefined, form(VALID))).rejects.toThrow("REDIRECT:/account/become-merchant");
  });

  it("shows a retry message when the database fails", async () => {
    mocks.create.mockRejectedValue(new Error("db down"));
    const result = await applyAsMerchantAction(undefined, form(VALID));
    expect(result?.formError).toBe("Could not send your application. Please try again.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
