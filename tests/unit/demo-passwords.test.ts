// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Demo password reset with Prisma and hashing mocked.
const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  accountUpdate: vi.fn((args: unknown) => ({ op: "account.update", args })),
  sessionDeleteMany: vi.fn((args: unknown) => ({ op: "session.deleteMany", args })),
  transaction: vi.fn(),
  hashPassword: vi.fn(async (p: string) => `hash(${p})`),
}));
vi.mock("server-only", () => ({}));
vi.mock("better-auth/crypto", () => ({ hashPassword: mocks.hashPassword }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    account: { update: mocks.accountUpdate },
    session: { deleteMany: mocks.sessionDeleteMany },
    $transaction: mocks.transaction,
  },
}));

const { DEMO_OWNER_EMAILS, resetDemoPasswords } = await import("../../scripts/demo-passwords-lib");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resetDemoPasswords", () => {
  it("only targets the six seeded @jcbstore.test owners", () => {
    expect(DEMO_OWNER_EMAILS).toHaveLength(6);
    for (const email of DEMO_OWNER_EMAILS) expect(email).toMatch(/@jcbstore\.test$/);
  });

  it("sets the hashed password and ends the sessions of each owner", async () => {
    mocks.userFindUnique.mockImplementation(async ({ where }: { where: { email: string } }) => ({
      id: `user-${where.email}`,
      accounts: [{ id: `acc-${where.email}` }],
    }));
    const report = await resetDemoPasswords("a-new-long-password");

    expect(report).toEqual({ reset: [...DEMO_OWNER_EMAILS], missing: [] });
    const first = DEMO_OWNER_EMAILS[0];
    expect(mocks.accountUpdate).toHaveBeenCalledWith({
      where: { id: `acc-${first}` },
      data: { password: "hash(a-new-long-password)" },
    });
    expect(mocks.sessionDeleteMany).toHaveBeenCalledWith({ where: { userId: `user-${first}` } });
    expect(mocks.transaction).toHaveBeenCalledTimes(6);
  });

  it("skips owners that do not exist or have no password login", async () => {
    mocks.userFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "u", accounts: [] });
    mocks.userFindUnique.mockResolvedValue({ id: "u2", accounts: [{ id: "a2" }] });
    const report = await resetDemoPasswords("a-new-long-password");

    expect(report.missing).toEqual(DEMO_OWNER_EMAILS.slice(0, 2));
    expect(report.reset).toHaveLength(4);
  });
});
