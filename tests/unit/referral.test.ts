import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_CLICKS_PER_IP_DAY,
  MAX_CLICKS_PER_VISITOR_DAY,
  landingPath,
  parseRefCode,
  philippineDayStart,
  shouldRecordClick,
} from "@/server/domain/referral";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  queryRaw: vi.fn(),
  count: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: mocks.queryRaw,
    referralClick: { findMany: mocks.findMany, count: mocks.count, create: mocks.create },
  };
  return {
    prisma: {
      affiliateProfile: { findFirst: mocks.findFirst },
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    },
  };
});
const { ipHash, recordReferralClick, referringAffiliateId, visitorHash } = await import("@/server/services/referrals");

describe("parseRefCode (US-23)", () => {
  it("accepts a code and uppercases it", () => {
    expect(parseRefCode("MARIA01")).toBe("MARIA01");
    expect(parseRefCode(" maria01 ")).toBe("MARIA01");
    expect(parseRefCode("AFF123")).toBe("AFF123");
  });

  it("rejects anything that is not a code", () => {
    for (const raw of ["", "MARIA", "01", "MARIA1", "MARIA-01", "ABCDEFGHI01", "MARIA01'", "<b>01", 42, null]) {
      expect(parseRefCode(raw)).toBeNull();
    }
    expect(parseRefCode(`A${"1".repeat(40)}`)).toBeNull();
  });
});

describe("landingPath (US-23)", () => {
  it("keeps a path on this site without its query", () => {
    expect(landingPath("/products/ube-cheesecake")).toBe("/products/ube-cheesecake");
    expect(landingPath("/products?category=coffee&ref=X01")).toBe("/products");
    expect(landingPath("/#top")).toBe("/");
  });

  it("refuses other sites and odd values", () => {
    for (const raw of ["https://evil.example/", "//evil.example", "products", "/a\\b", "/a\nb", 5, undefined]) {
      expect(landingPath(raw)).toBe("/");
    }
  });

  it("caps the length", () => {
    expect(landingPath(`/${"a".repeat(500)}`)).toHaveLength(200);
  });
});

describe("philippineDayStart (US-23)", () => {
  it("is midnight in Manila (16:00 UTC the day before)", () => {
    expect(philippineDayStart(new Date("2026-12-18T05:00:00Z"))).toEqual(new Date("2026-12-17T16:00:00Z"));
  });

  it("starts a new day at Manila midnight, not UTC midnight", () => {
    expect(philippineDayStart(new Date("2026-12-18T15:59:59Z"))).toEqual(new Date("2026-12-17T16:00:00Z"));
    expect(philippineDayStart(new Date("2026-12-18T16:00:00Z"))).toEqual(new Date("2026-12-18T16:00:00Z"));
  });
});

describe("visitorHash (US-23)", () => {
  beforeEach(() => vi.stubEnv("REFERRAL_HASH_SALT", "s".repeat(64)));

  it("is the same for the same visitor and differs otherwise", () => {
    const a = visitorHash("203.0.113.5", "Firefox");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("203.0.113.5");
    expect(visitorHash("203.0.113.5", "Firefox")).toBe(a);
    expect(visitorHash("203.0.113.6", "Firefox")).not.toBe(a);
    expect(visitorHash("203.0.113.5", "Chrome")).not.toBe(a);
  });

  it("depends on the salt", () => {
    const a = visitorHash("203.0.113.5", "Firefox");
    vi.stubEnv("REFERRAL_HASH_SALT", "t".repeat(64));
    expect(visitorHash("203.0.113.5", "Firefox")).not.toBe(a);
  });

  it("refuses to run without a salt", () => {
    vi.stubEnv("REFERRAL_HASH_SALT", "");
    expect(() => visitorHash("203.0.113.5", "Firefox")).toThrow("REFERRAL_HASH_SALT is missing");
    vi.stubEnv("REFERRAL_HASH_SALT", "short-salt");
    expect(() => visitorHash("203.0.113.5", "Firefox")).toThrow("shorter than 32 characters");
  });

  it("hashes the IP alone for the per-IP cap", () => {
    expect(ipHash(null)).toBeNull();
    const a = ipHash("203.0.113.5");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(ipHash("203.0.113.5")).toBe(a);
    expect(a).not.toBe(visitorHash("203.0.113.5", ""));
  });
});

describe("recordReferralClick (US-23)", () => {
  const input = {
    code: "MARIA01",
    visitor: "v".repeat(64),
    ip: "i".repeat(64),
    path: "/",
    now: new Date("2026-12-18T05:00:00Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({ id: "aff-1" });
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(0);
    mocks.queryRaw.mockResolvedValue([{ locked: true }]);
    mocks.create.mockResolvedValue({});
  });

  it("stops recording after 100 clicks a day from one IP, whatever the user agent (security review)", async () => {
    mocks.count.mockResolvedValue(MAX_CLICKS_PER_IP_DAY);
    expect(await recordReferralClick(input)).toEqual({ valid: true, recorded: false });
    expect(mocks.count).toHaveBeenCalledWith({
      where: { ipHash: input.ip, createdAt: { gte: new Date("2026-12-17T16:00:00Z") } },
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("does not wait for a click from the same IP in progress (security review)", async () => {
    mocks.queryRaw.mockResolvedValue([{ locked: false }]);
    expect(await recordReferralClick(input)).toEqual({ valid: true, recorded: false });
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("ignores a code that is not an approved affiliate's", async () => {
    mocks.findFirst.mockResolvedValue(null);
    expect(await recordReferralClick(input)).toEqual({ valid: false });
    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { code: "MARIA01", status: "APPROVED" } }),
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("records a click of an approved affiliate", async () => {
    expect(await recordReferralClick(input)).toEqual({ valid: true, recorded: true });
    expect(mocks.queryRaw).toHaveBeenCalled();
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { visitorHash: input.visitor, createdAt: { gte: new Date("2026-12-17T16:00:00Z") } },
      select: { affiliateId: true },
    });
    expect(mocks.create).toHaveBeenCalledWith({
      data: { affiliateId: "aff-1", visitorHash: input.visitor, ipHash: input.ip, landingPath: "/" },
    });
  });

  it("stops recording after 20 clicks a day but the code stays valid", async () => {
    const others = (n: number) => Array.from({ length: n }, (_, i) => ({ affiliateId: `other-${i}` }));
    mocks.findMany.mockResolvedValue(others(MAX_CLICKS_PER_VISITOR_DAY - 1));
    expect(await recordReferralClick(input)).toEqual({ valid: true, recorded: true });
    mocks.findMany.mockResolvedValue(others(MAX_CLICKS_PER_VISITOR_DAY));
    mocks.create.mockClear();
    expect(await recordReferralClick(input)).toEqual({ valid: true, recorded: false });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("records a visitor once per affiliate per day but the code stays valid (US-26)", async () => {
    mocks.findMany.mockResolvedValue([{ affiliateId: "aff-1" }]);
    expect(await recordReferralClick(input)).toEqual({ valid: true, recorded: false });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("recordReferralClick when the database write fails (US-23)", () => {
  it("keeps the code valid so the cookie is still set", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.findFirst.mockResolvedValue({ id: "aff-1" });
    mocks.queryRaw.mockRejectedValueOnce(new Error("Unable to start a transaction in the given time."));
    const result = await recordReferralClick({ code: "MARIA01", visitor: "v".repeat(64), ip: null, path: "/" });
    expect(result).toEqual({ valid: true, recorded: false });
    expect(console.error).toHaveBeenCalledWith(
      "Referral click not recorded",
      "Unable to start a transaction in the given time.",
    );
  });
});

describe("shouldRecordClick (US-26)", () => {
  it("records the first click of the day for an affiliate", () => {
    expect(shouldRecordClick([], "aff-1")).toBe(true);
    expect(shouldRecordClick(["aff-2", "aff-3"], "aff-1")).toBe(true);
  });

  it("does not record a second click for the same affiliate on the same day", () => {
    expect(shouldRecordClick(["aff-2", "aff-1"], "aff-1")).toBe(false);
  });

  it("does not record past 20 clicks a day, even for a new affiliate", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `aff-${i + 10}`);
    expect(shouldRecordClick(twenty.slice(0, 19), "aff-1")).toBe(true);
    expect(shouldRecordClick(twenty, "aff-1")).toBe(false);
  });

  it("counts again from Philippine midnight (16:00 UTC), not UTC midnight", async () => {
    const at = (iso: string) => ({ code: "MARIA01", visitor: "v".repeat(64), ip: null, path: "/", now: new Date(iso) });
    mocks.findFirst.mockResolvedValue({ id: "aff-1" });
    mocks.create.mockResolvedValue({});

    // 23:59:59 in Manila: today's clicks are counted from Dec 17 16:00 UTC, so one already counted.
    mocks.findMany.mockImplementation(({ where }) =>
      Promise.resolve(where.createdAt.gte < new Date("2026-12-18T16:00:00Z") ? [{ affiliateId: "aff-1" }] : []),
    );
    expect(await recordReferralClick(at("2026-12-18T15:59:59Z"))).toEqual({ valid: true, recorded: false });
    // 00:00 in Manila: a new day, the click counts again.
    expect(await recordReferralClick(at("2026-12-18T16:00:00Z"))).toEqual({ valid: true, recorded: true });
    // UTC midnight (08:00 in Manila) is still the same Philippine day as 00:00.
    expect(philippineDayStart(new Date("2026-12-19T00:00:00Z"))).toEqual(new Date("2026-12-18T16:00:00Z"));
  });
});

describe("referringAffiliateId (US-24)", () => {
  it("gives the approved affiliate of the cookie's code", async () => {
    mocks.findFirst.mockResolvedValue({ id: "aff-1", userId: "maria" });
    expect(await referringAffiliateId("maria01", "juan")).toBe("aff-1");
    expect(mocks.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { code: "MARIA01", status: "APPROVED" } }),
    );
  });

  it("gives null without a cookie, for a bad or unknown code, and for the buyer's own code", async () => {
    mocks.findFirst.mockClear();
    expect(await referringAffiliateId(undefined, "juan")).toBeNull();
    expect(await referringAffiliateId("not a code", "juan")).toBeNull();
    expect(mocks.findFirst).not.toHaveBeenCalled();
    mocks.findFirst.mockResolvedValue(null);
    expect(await referringAffiliateId("NOPE01", "juan")).toBeNull();
    mocks.findFirst.mockResolvedValue({ id: "aff-1", userId: "maria" });
    expect(await referringAffiliateId("MARIA01", "maria")).toBeNull();
  });
});
