import { beforeEach, describe, expect, it, vi } from "vitest";

// US-33: ratesSchema, updateRates and updateRatesAction with the admin guard, Prisma and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  updateMany: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/db", () => ({ prisma: { setting: { updateMany: mocks.updateMany } } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { ratesSchema } = await import("@/lib/validation/settings");
const { updateRates } = await import("@/server/services/settings");
const { updateRatesAction } = await import("@/app/admin/settings/actions");

const VERSION = "2026-12-20T01:02:03.456Z";
const valid = {
  platformFee: "5",
  defaultCommission: "10",
  minCommission: "5",
  maxCommission: "30",
  updatedAt: VERSION,
};
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const errors = (fields: Record<string, string>) => {
  const result = ratesSchema.safeParse(fields);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
  mocks.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("ratesSchema (US-33)", () => {
  it("turns percents with up to 2 decimals into basis points", () => {
    expect(ratesSchema.parse({ ...valid, platformFee: "5.25", defaultCommission: "12.5 %" })).toEqual({
      platformFee: 525,
      defaultCommission: 1250,
      minCommission: 500,
      maxCommission: 3000,
      updatedAt: VERSION,
    });
  });

  it("accepts the edges: 0% and 50%", () => {
    expect(
      ratesSchema.safeParse({ ...valid, platformFee: "50", minCommission: "0", maxCommission: "50" }).success,
    ).toBe(true);
    expect(
      ratesSchema.safeParse({
        ...valid,
        platformFee: "0",
        minCommission: "0",
        defaultCommission: "0",
        maxCommission: "0",
      }).success,
    ).toBe(true);
  });

  it("refuses a fee or commission over 50%", () => {
    expect(errors({ ...valid, platformFee: "50.01" })).toEqual({ platformFee: "Choose from 0% to 50%." });
    expect(errors({ ...valid, maxCommission: "51" })).toEqual({ maxCommission: "Choose from 0% to 50%." });
  });

  it("refuses bad numbers", () => {
    expect(errors({ ...valid, platformFee: "" })).toEqual({ platformFee: "Enter the platform fee." });
    for (const bad of ["-1", "5.255", "abc", "1e1"])
      expect(errors({ ...valid, platformFee: bad })).toHaveProperty("platformFee");
  });

  it("keeps minimum ≤ default ≤ maximum", () => {
    expect(errors({ ...valid, minCommission: "11" })).toEqual({
      minCommission: "The minimum must be at or below the default commission.",
    });
    expect(errors({ ...valid, maxCommission: "9.99" })).toEqual({
      maxCommission: "The maximum must be at or above the default commission.",
    });
  });

  it("refuses unknown fields and a bad version", () => {
    expect(ratesSchema.safeParse({ ...valid, returnWindowDays: "0" }).success).toBe(false);
    expect(ratesSchema.safeParse({ ...valid, updatedAt: "yesterday" }).success).toBe(false);
  });
});

describe("updateRates (US-33)", () => {
  it("saves only the version the admin saw", async () => {
    expect(await updateRates(ratesSchema.parse(valid))).toBe(true);
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: 1, updatedAt: { gte: new Date(VERSION), lt: new Date("2026-12-20T01:02:03.457Z") } },
      data: { platformFeeBps: 500, defaultCommissionBps: 1000, minCommissionBps: 500, maxCommissionBps: 3000 },
    });
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect(await updateRates(ratesSchema.parse(valid))).toBe(false);
  });
});

describe("updateRatesAction (US-33)", () => {
  it("saves and refreshes the site", async () => {
    expect(await updateRatesAction(undefined, form(valid))).toEqual({ savedAt: expect.any(Number) });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("checks the admin before anything else", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(updateRatesAction(undefined, form(valid))).rejects.toThrow("REDIRECT");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("shows field errors and keeps what was typed", async () => {
    const result = await updateRatesAction(undefined, form({ ...valid, platformFee: "60" }));
    expect(result).toEqual({
      fieldErrors: { platformFee: "Choose from 0% to 50%." },
      values: { platformFee: "60", defaultCommission: "10", minCommission: "5", maxCommission: "30" },
    });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a tampered form", async () => {
    expect(await updateRatesAction(undefined, form({ ...valid, attributionDays: "0" }))).toMatchObject({
      formError: expect.any(String),
    });
    expect(await updateRatesAction(undefined, form({ ...valid, updatedAt: "x" }))).toMatchObject({
      formError: expect.any(String),
    });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("keeps the typed values when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.updateMany.mockRejectedValue(new Error("connection lost"));
    expect(await updateRatesAction(undefined, form(valid))).toMatchObject({
      formError: "Could not save the settings. Please try again.",
      values: { platformFee: "5" },
    });
  });

  it("says when another admin saved first", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect(await updateRatesAction(undefined, form(valid))).toMatchObject({
      formError: expect.stringContaining("changed since you opened"),
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
