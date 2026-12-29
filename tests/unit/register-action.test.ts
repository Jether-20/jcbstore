import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIError } from "better-auth/api";

// registerAction (US-01, TS-09) with Better Auth, the database throttle and Next.js mocked.
const mocks = vi.hoisted(() => ({
  signUpEmail: vi.fn(),
  reserveSignUp: vi.fn(),
  releaseSignUp: vi.fn(),
  moveGuestCartToAccount: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { signUpEmail: mocks.signUpEmail } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
vi.mock("@/lib/cart", () => ({ moveGuestCartToAccount: mocks.moveGuestCartToAccount }));
vi.mock("@/server/services/login-throttle", () => ({
  clientIp: () => "203.0.113.7",
  reserveSignUp: mocks.reserveSignUp,
  releaseSignUp: mocks.releaseSignUp,
}));

const { registerAction } = await import("@/app/(auth)/actions");

function register(fields: Record<string, string> = {}) {
  const data = new FormData();
  const all = { email: "john.doe@gmail.com", password: "secret123", confirmPassword: "secret123", ...fields };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  return registerAction(undefined, data);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reserveSignUp.mockResolvedValue({ allowed: true });
  mocks.releaseSignUp.mockResolvedValue(undefined);
  mocks.signUpEmail.mockResolvedValue({ user: { id: "user-1" } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("registerAction", () => {
  it("counts the account, creates it, moves the cart and redirects", async () => {
    await expect(register()).rejects.toThrow("REDIRECT:/");
    expect(mocks.reserveSignUp).toHaveBeenCalledWith("203.0.113.7");
    expect(mocks.moveGuestCartToAccount).toHaveBeenCalledWith("user-1");
    expect(mocks.releaseSignUp).not.toHaveBeenCalled();
  });

  it("creates nothing when the network reached its limit", async () => {
    mocks.reserveSignUp.mockResolvedValue({ allowed: false, retryAt: new Date(Date.now() + 11.5 * 60 * 1000) });
    expect(await register()).toEqual({
      formError: "Too many new accounts from your network. Please try again in 12 minutes.",
      email: "john.doe@gmail.com",
    });
    expect(mocks.signUpEmail).not.toHaveBeenCalled();
  });

  it("does not count a form with errors", async () => {
    expect((await register({ confirmPassword: "other" }))?.fieldErrors?.confirmPassword).toBeTruthy();
    expect(mocks.reserveSignUp).not.toHaveBeenCalled();
  });

  it("gives the place back when the email is already used", async () => {
    mocks.signUpEmail.mockRejectedValue(
      new APIError("UNPROCESSABLE_ENTITY", { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }),
    );
    expect((await register())?.fieldErrors?.email).toBe("An account with this email already exists.");
    expect(mocks.releaseSignUp).toHaveBeenCalledWith("203.0.113.7");
  });

  it("creates nothing when the limit cannot be checked", async () => {
    mocks.reserveSignUp.mockRejectedValue(new Error("db down"));
    expect((await register())?.formError).toBe("Could not create your account. Please try again.");
    expect(mocks.signUpEmail).not.toHaveBeenCalled();
  });
});
