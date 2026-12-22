import { beforeEach, describe, expect, it, vi } from "vitest";
import { storeProfileSchema } from "@/lib/validation/merchant";
import { isRecentGcashChange } from "@/server/domain/payout";

// US-38 A merchant edits their own store profile: schema, service and action.
const mocks = vi.hoisted(() => ({
  requireMerchant: vi.fn(),
  revalidatePath: vi.fn(),
  queryRaw: vi.fn(),
  updateMany: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/session", () => ({ requireMerchant: mocks.requireMerchant }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/db", () => {
  const tx = { $queryRaw: mocks.queryRaw, merchantProfile: { updateMany: mocks.updateMany } };
  return { prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
const { updateStoreProfile } = await import("@/server/services/merchant-store");
const { updateStoreProfileAction } = await import("@/app/merchant/store/actions");

const VALID = {
  description: "Traditional Filipino rice cakes made by hand every morning.",
  contactNumber: "0917 123 4567",
  gcashNumber: "+63 918 765 4321",
};
const PARSED = { ...VALID, contactNumber: "09171234567", gcashNumber: "09187654321" };

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireMerchant.mockResolvedValue({ user: { id: "u1" }, merchant: { id: "m1" } });
  mocks.queryRaw.mockResolvedValue([{ gcash_number: "09187654321", slug: "lola-nenas-kakanin" }]);
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("storeProfileSchema", () => {
  it("accepts the three fields and normalizes the numbers", () => {
    expect(storeProfileSchema.parse(VALID)).toEqual(PARSED);
  });

  it("uses the application rules", () => {
    const r = storeProfileSchema.safeParse({
      description: "Too short",
      contactNumber: "02 8123 4567",
      gcashNumber: "",
    });
    expect(r.success).toBe(false);
    const messages = Object.fromEntries(r.error!.issues.map((i) => [i.path[0], i.message]));
    expect(messages).toEqual({
      description: "Use at least 20 characters.",
      contactNumber: "Enter a mobile number like 0917 123 4567.",
      gcashNumber: "Enter your GCash number.",
    });
    expect(storeProfileSchema.safeParse({ ...VALID, description: `${"a".repeat(20)} <script>` }).success).toBe(false);
    expect(storeProfileSchema.safeParse({ ...VALID, description: "a".repeat(501) }).success).toBe(false);
  });

  it("refuses the store name, slug, status and any other field", () => {
    for (const extra of ["storeName", "slug", "status", "userId", "id"]) {
      const r = storeProfileSchema.safeParse({ ...VALID, [extra]: "x" });
      expect(r.success).toBe(false);
      expect(r.error!.issues[0].code).toBe("unrecognized_keys");
    }
  });
});

describe("updateStoreProfile", () => {
  it("changes only the three fields of a merchant that is still APPROVED", async () => {
    expect(await updateStoreProfile("m1", "u1", PARSED)).toEqual({ ok: true, slug: "lola-nenas-kakanin" });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "m1", status: "APPROVED" },
      data: { description: PARSED.description, contactNumber: "09171234567", gcashNumber: "09187654321" },
    });
  });

  it("locks the row before comparing the GCash number (security review L2)", async () => {
    await updateStoreProfile("m1", "u1", PARSED);
    const sql = mocks.queryRaw.mock.calls[0][0].join("?").replace(/\s+/g, " ");
    expect(sql).toContain("FROM merchant_profiles WHERE id = ?::uuid FOR UPDATE");
    expect(mocks.queryRaw.mock.calls[0][1]).toBe("m1");
  });

  it("saves when the GCash number changed, and only then (security review L1)", async () => {
    const now = new Date("2026-12-22T12:00:00Z");
    await updateStoreProfile("m1", "u1", PARSED, now);
    expect(mocks.updateMany.mock.calls[0][0].data).not.toHaveProperty("gcashChangedAt");
    mocks.queryRaw.mockResolvedValue([{ gcash_number: "09170000000", slug: "s" }]);
    await updateStoreProfile("m1", "u1", PARSED, now);
    expect(mocks.updateMany.mock.calls[1][0].data.gcashChangedAt).toEqual(now);
  });

  it("saves nothing for an unknown merchant", async () => {
    mocks.queryRaw.mockResolvedValue([]);
    expect(await updateStoreProfile("m1", "u1", PARSED)).toEqual({ ok: false });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("saves nothing for a merchant suspended meanwhile", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect(await updateStoreProfile("m1", "u1", PARSED)).toEqual({ ok: false });
  });

  it("logs a GCash change without the number", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await updateStoreProfile("m1", "u1", PARSED);
    expect(info).not.toHaveBeenCalled();
    mocks.queryRaw.mockResolvedValue([{ gcash_number: "09170000000", slug: "s" }]);
    await updateStoreProfile("m1", "u1", PARSED);
    expect(info).toHaveBeenCalledWith("updateStoreProfile: GCash number changed", { userId: "u1", merchantId: "m1" });
    expect(JSON.stringify(info.mock.calls)).not.toMatch(/0918|0917/);
    info.mockRestore();
  });

  it("never touches payouts, so an open request keeps its GCash number", async () => {
    await updateStoreProfile("m1", "u1", PARSED);
    // The transaction client here has only merchantProfile: any payout write would throw.
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe("updateStoreProfileAction", () => {
  it("saves the logged-in merchant's own profile and refreshes both pages", async () => {
    const state = await updateStoreProfileAction(undefined, form(VALID));
    expect(state).toEqual({ savedAt: expect.any(Number) });
    expect(mocks.updateMany.mock.calls[0][0].where.id).toBe("m1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/merchant/store");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/store/lola-nenas-kakanin");
  });

  it("checks the merchant before anything else", async () => {
    mocks.requireMerchant.mockRejectedValue(new Error("REDIRECT"));
    await expect(updateStoreProfileAction(undefined, form(VALID))).rejects.toThrow("REDIRECT");
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("refuses a tampered form without saving", async () => {
    for (const extra of ["storeName", "slug", "status", "merchantId"]) {
      const state = await updateStoreProfileAction(undefined, form({ ...VALID, [extra]: "x" }));
      expect(state?.formError).toBe("Could not save your store profile. Please try again.");
    }
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("shows field errors and keeps what was typed", async () => {
    const fields = { ...VALID, gcashNumber: "12345" };
    const state = await updateStoreProfileAction(undefined, form(fields));
    expect(state).toEqual({
      fieldErrors: { gcashNumber: "Enter a mobile number like 0917 123 4567." },
      values: fields,
    });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("says so when the store was suspended meanwhile", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    const state = await updateStoreProfileAction(undefined, form(VALID));
    expect(state?.formError).toBe("Your store can no longer be edited.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("shows a general error when saving fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.updateMany.mockRejectedValue(new Error("db down"));
    const state = await updateStoreProfileAction(undefined, form(VALID));
    expect(state?.formError).toBe("Could not save your store profile. Please try again.");
    error.mockRestore();
  });
});

describe("isRecentGcashChange (security review L1)", () => {
  const requested = new Date("2026-12-22T12:00:00Z");
  it("flags a change within 7 days before the request, or after it", () => {
    expect(isRecentGcashChange(null, requested)).toBe(false);
    expect(isRecentGcashChange(new Date("2026-12-15T12:00:00Z"), requested)).toBe(true);
    expect(isRecentGcashChange(new Date("2026-12-15T11:59:59Z"), requested)).toBe(false);
    expect(isRecentGcashChange(new Date("2026-12-23T00:00:00Z"), requested)).toBe(true);
  });
});
