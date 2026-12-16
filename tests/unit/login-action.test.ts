import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIError } from "better-auth/api";

// loginAction (US-02) with Better Auth, the database throttle and Next.js mocked.
const mocks = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  reserveLogin: vi.fn(),
  finishLogin: vi.fn(),
  moveGuestCartToAccount: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { signInEmail: mocks.signInEmail } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/cart", () => ({ moveGuestCartToAccount: mocks.moveGuestCartToAccount }));
vi.mock("@/server/services/login-throttle", () => ({
  clientIp: () => "203.0.113.7",
  throttleKeys: () => [{ key: "email:x", kind: "email" }],
  reserveLogin: mocks.reserveLogin,
  finishLogin: mocks.finishLogin,
}));

const { loginAction } = await import("@/app/(auth)/actions");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const valid = { email: " John.Doe@Gmail.com ", password: "secret123", next: "/account" };
const invalidCredentials = () => new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reserveLogin.mockResolvedValue({ allowed: true, keys: [{ key: "email:x", kind: "email" }] });
  mocks.finishLogin.mockResolvedValue(undefined);
  mocks.moveGuestCartToAccount.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loginAction", () => {
  it("signs in with the normalized email and redirects to next", async () => {
    mocks.signInEmail.mockResolvedValue({});
    await expect(loginAction(undefined, form({ ...valid, rememberMe: "on" }))).rejects.toThrow("REDIRECT:/account");
    expect(mocks.signInEmail).toHaveBeenCalledWith(
      expect.objectContaining({ body: { email: "john.doe@gmail.com", password: "secret123", rememberMe: true } }),
    );
    expect(mocks.finishLogin).toHaveBeenCalledWith(expect.anything(), true);
  });

  it("does not remember the session when the box is unchecked", async () => {
    mocks.signInEmail.mockResolvedValue({});
    await expect(loginAction(undefined, form(valid))).rejects.toThrow("REDIRECT");
    expect(mocks.signInEmail.mock.calls[0][0].body.rememberMe).toBe(false);
  });

  it("shows one generic message for a wrong password or unknown email, and keeps the email", async () => {
    mocks.signInEmail.mockRejectedValue(invalidCredentials());
    const state = await loginAction(undefined, form(valid));
    expect(state).toEqual({ error: "Incorrect email or password.", email: "John.Doe@Gmail.com", rememberMe: false });
    expect(JSON.stringify(state)).not.toContain("secret123");
    expect(mocks.finishLogin).toHaveBeenCalledWith(expect.anything(), false);
  });

  it("gives the same message for invalid input without calling Better Auth", async () => {
    const state = await loginAction(undefined, form({ ...valid, email: "not-an-email" }));
    expect(state?.error).toBe("Incorrect email or password.");
    expect(mocks.signInEmail).not.toHaveBeenCalled();
    expect(mocks.reserveLogin).not.toHaveBeenCalled();
  });

  it("shows a try-again message for errors that are not about the credentials", async () => {
    mocks.signInEmail.mockRejectedValue(new Error("connection refused"));
    expect((await loginAction(undefined, form(valid)))?.error).toBe("Could not log you in. Please try again.");
  });

  it("refuses a locked login without checking the password", async () => {
    mocks.reserveLogin.mockResolvedValue({ allowed: false, retryAt: new Date(Date.now() + 14.5 * 60 * 1000) });
    const state = await loginAction(undefined, form(valid));
    expect(state?.error).toBe("Too many failed attempts. Please try again in 15 minutes.");
    expect(mocks.signInEmail).not.toHaveBeenCalled();
  });

  it("still logs the user in if the throttle update fails after a correct password", async () => {
    mocks.signInEmail.mockResolvedValue({});
    mocks.finishLogin.mockRejectedValue(new Error("db down"));
    await expect(loginAction(undefined, form(valid))).rejects.toThrow("REDIRECT:/account");
  });

  it("ignores an off-site next value", async () => {
    mocks.signInEmail.mockResolvedValue({});
    await expect(loginAction(undefined, form({ ...valid, next: "/\\evil.com" }))).rejects.toThrow("REDIRECT:/");
  });
});

describe("loginAction moves the guest cart (US-19)", () => {
  it("moves the guest cart into the account after a successful login", async () => {
    mocks.signInEmail.mockResolvedValue({ user: { id: "user-1" } });
    await expect(loginAction(undefined, form(valid))).rejects.toThrow("REDIRECT:/account");
    expect(mocks.moveGuestCartToAccount).toHaveBeenCalledWith("user-1");
  });

  it("still logs in when moving the cart fails", async () => {
    mocks.signInEmail.mockResolvedValue({ user: { id: "user-1" } });
    mocks.moveGuestCartToAccount.mockRejectedValue(new Error("db down"));
    await expect(loginAction(undefined, form(valid))).rejects.toThrow("REDIRECT:/account");
  });

  it("does not touch the cart when the login fails", async () => {
    mocks.signInEmail.mockRejectedValue(invalidCredentials());
    await loginAction(undefined, form(valid));
    expect(mocks.moveGuestCartToAccount).not.toHaveBeenCalled();
  });
});
