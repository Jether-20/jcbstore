import { beforeEach, describe, expect, it, vi } from "vitest";

// updateNameAction (US-03) with the session guard, Prisma, Better Auth and Next.js mocked.
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  update: vi.fn(),
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/db", () => ({ prisma: { user: { update: mocks.update } } }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { updateNameAction } = await import("@/app/account/profile/actions");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1", email: "juan@x.test" });
  mocks.update.mockResolvedValue({});
  mocks.getSession.mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("updateNameAction", () => {
  it("does nothing without a session (the guard redirects to login)", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT:/login?next=%2Faccount%2Fprofile"));
    await expect(updateNameAction(undefined, form({ firstName: "Juan" }))).rejects.toThrow("REDIRECT:/login");
    expect(mocks.requireUser).toHaveBeenCalledWith("/account/profile");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("updates only the session user's own names and display name", async () => {
    const result = await updateNameAction(undefined, form({ firstName: " Juan ", lastName: "Dela  Cruz" }));
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { firstName: "Juan", lastName: "Dela Cruz", name: "Juan Dela Cruz" },
    });
    expect(result?.savedAt).toEqual(expect.any(Number));
  });

  it("stores an empty last name as null", async () => {
    await updateNameAction(undefined, form({ firstName: "Juan", lastName: "" }));
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { firstName: "Juan", lastName: null, name: "Juan" } }),
    );
  });

  it("refreshes the session cookie cache and the layout so the header shows the new name", async () => {
    await updateNameAction(undefined, form({ firstName: "Juan" }));
    expect(mocks.getSession).toHaveBeenCalledWith(expect.objectContaining({ query: { disableCookieCache: true } }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("returns field errors and keeps the typed values", async () => {
    const result = await updateNameAction(undefined, form({ firstName: "  ", lastName: "<b>" }));
    expect(result).toEqual({
      fieldErrors: {
        firstName: "Enter your first name.",
        lastName: "Use letters, spaces, apostrophes, hyphens or periods only.",
      },
      values: { firstName: "  ", lastName: "<b>" },
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses extra fields such as an id or email", async () => {
    const result = await updateNameAction(undefined, form({ firstName: "Juan", id: "user-2", email: "x@y.z" }));
    expect(result?.formError).toBe("Could not save your name. Please try again.");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows a retry message when the database fails", async () => {
    mocks.update.mockRejectedValue(new Error("db down"));
    const result = await updateNameAction(undefined, form({ firstName: "Juan" }));
    expect(result).toMatchObject({ formError: "Could not save your name. Please try again." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
