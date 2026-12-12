import { beforeEach, describe, expect, it, vi } from "vitest";

// US-04 server guards (src/server/auth/session.ts and api.ts), with Better Auth, Prisma and Next.js mocked.
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  merchantProfile: vi.fn(),
  affiliateProfile: vi.fn(),
  requestHeaders: new Headers(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/lib/db", () => ({
  prisma: {
    merchantProfile: { findUnique: mocks.merchantProfile },
    affiliateProfile: { findUnique: mocks.affiliateProfile },
  },
}));
vi.mock("next/headers", () => ({ headers: async () => mocks.requestHeaders }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { requireAdmin, requireAffiliate, requireMerchant, requireUser } = await import("@/server/auth/session");
const { apiRequireAdmin, apiRequireMerchant, apiRequireUser } = await import("@/server/auth/api");

function signedIn(role: "CUSTOMER" | "ADMIN" = "CUSTOMER") {
  mocks.getSession.mockResolvedValue({
    user: { id: "u1", email: "a@b.test", name: "A B", firstName: "A", lastName: "B", role },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requestHeaders = new Headers({ "x-jcb-path": "/account/orders?page=2" });
  mocks.getSession.mockResolvedValue(null);
  mocks.merchantProfile.mockResolvedValue(null);
  mocks.affiliateProfile.mockResolvedValue(null);
});

describe("page and action guards", () => {
  it("sends a guest to login with the requested page as next", async () => {
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login?next=%2Faccount%2Forders%3Fpage%3D2");
  });

  it("uses an explicit next over the header, and never an unsafe one", async () => {
    await expect(requireUser("/cart")).rejects.toThrow("REDIRECT:/login?next=%2Fcart");
    mocks.requestHeaders = new Headers({ "x-jcb-path": "//evil.com" });
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/login");
  });

  it("checks the session in the database, not the cookie cache", async () => {
    signedIn();
    await requireUser();
    expect(mocks.getSession).toHaveBeenCalledWith(expect.objectContaining({ query: { disableCookieCache: true } }));
  });

  it("returns the user when logged in", async () => {
    signedIn();
    await expect(requireUser()).resolves.toMatchObject({ id: "u1", role: "CUSTOMER" });
  });

  it("sends a customer away from admin to home", async () => {
    signedIn("CUSTOMER");
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/");
  });

  it("lets an admin in", async () => {
    signedIn("ADMIN");
    await expect(requireAdmin()).resolves.toMatchObject({ role: "ADMIN" });
  });

  it.each([null, "PENDING", "REJECTED", "SUSPENDED"])(
    "sends a merchant with profile %s to /account",
    async (status) => {
      signedIn();
      mocks.merchantProfile.mockResolvedValue(status ? { id: "m1", status } : null);
      await expect(requireMerchant()).rejects.toThrow("REDIRECT:/account");
    },
  );

  it("returns the approved merchant profile, looked up by the user's own id", async () => {
    signedIn();
    mocks.merchantProfile.mockResolvedValue({ id: "m1", status: "APPROVED" });
    await expect(requireMerchant()).resolves.toMatchObject({ user: { id: "u1" }, merchant: { id: "m1" } });
    expect(mocks.merchantProfile).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u1" } }));
  });

  it("checks the affiliate profile the same way", async () => {
    signedIn();
    mocks.affiliateProfile.mockResolvedValue({ id: "a1", status: "PENDING" });
    await expect(requireAffiliate()).rejects.toThrow("REDIRECT:/account");
  });

  it("never looks up a profile for a guest", async () => {
    await expect(requireMerchant()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.merchantProfile).not.toHaveBeenCalled();
  });
});

describe("route handler guards", () => {
  it("answers 401 with no session", async () => {
    const access = await apiRequireUser();
    expect(access.ok).toBe(false);
    if (!access.ok) expect(access.response.status).toBe(401);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("answers 403 for the wrong role or profile", async () => {
    signedIn("CUSTOMER");
    const admin = await apiRequireAdmin();
    if (admin.ok) throw new Error("expected denial");
    expect(admin.response.status).toBe(403);

    mocks.merchantProfile.mockResolvedValue({ id: "m1", status: "SUSPENDED" });
    const merchant = await apiRequireMerchant();
    if (merchant.ok) throw new Error("expected denial");
    expect(merchant.response.status).toBe(403);
  });

  it("returns the user and profile when allowed", async () => {
    signedIn();
    mocks.merchantProfile.mockResolvedValue({ id: "m1", status: "APPROVED" });
    const access = await apiRequireMerchant();
    expect(access).toMatchObject({ ok: true, value: { user: { id: "u1" }, merchant: { id: "m1" } } });
  });
});
