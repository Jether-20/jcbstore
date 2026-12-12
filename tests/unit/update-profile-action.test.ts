import { beforeEach, describe, expect, it, vi } from "vitest";

// updateProfileAction (US-03, US-03a) with the session guard, Prisma, Better Auth and Next.js mocked.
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
vi.mock("@/server/domain/age", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/domain/age")>()),
  todayInManila: () => "2026-12-12",
}));

const { updateProfileAction } = await import("@/app/account/profile/actions");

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

describe("updateProfileAction", () => {
  it("does nothing without a session (the guard redirects to login)", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT:/login?next=%2Faccount%2Fprofile"));
    await expect(updateProfileAction(undefined, form({ firstName: "Juan" }))).rejects.toThrow("REDIRECT:/login");
    expect(mocks.requireUser).toHaveBeenCalledWith("/account/profile");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("updates only the session user's own names and display name", async () => {
    const result = await updateProfileAction(undefined, form({ firstName: " Juan ", lastName: "Dela  Cruz" }));
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        firstName: "Juan",
        middleName: null,
        lastName: "Dela Cruz",
        name: "Juan Dela Cruz",
        birthDate: null,
        maritalStatus: null,
      },
    });
    expect(result?.savedAt).toEqual(expect.any(Number));
  });

  it("stores an empty last name as null", async () => {
    await updateProfileAction(undefined, form({ firstName: "Juan", lastName: "" }));
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ firstName: "Juan", lastName: null, name: "Juan" }) }),
    );
  });

  it("refreshes the session cookie cache and the layout so the header shows the new name", async () => {
    await updateProfileAction(undefined, form({ firstName: "Juan" }));
    expect(mocks.getSession).toHaveBeenCalledWith(expect.objectContaining({ query: { disableCookieCache: true } }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("saves personal info; the display name leaves out the middle name", async () => {
    await updateProfileAction(
      undefined,
      form({
        firstName: "Juan",
        middleName: "Santos",
        lastName: "Cruz",
        birthDate: "1990-05-01",
        maritalStatus: "MARRIED",
      }),
    );
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          firstName: "Juan",
          middleName: "Santos",
          lastName: "Cruz",
          name: "Juan Cruz",
          birthDate: new Date("1990-05-01T00:00:00Z"),
          maritalStatus: "MARRIED",
        },
      }),
    );
  });

  it("refuses an under-18 date of birth", async () => {
    const result = await updateProfileAction(undefined, form({ firstName: "Juan", birthDate: "2010-01-01" }));
    expect(result?.fieldErrors?.birthDate).toBe("You must be at least 18 years old.");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("returns field errors and keeps the typed values", async () => {
    const result = await updateProfileAction(undefined, form({ firstName: "  ", lastName: "<b>" }));
    expect(result).toEqual({
      fieldErrors: {
        firstName: "Enter your first name.",
        lastName: "Use letters, spaces, apostrophes, hyphens or periods only.",
      },
      values: { firstName: "  ", middleName: "", lastName: "<b>", birthDate: "", maritalStatus: "" },
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses extra fields such as an id or email", async () => {
    const result = await updateProfileAction(undefined, form({ firstName: "Juan", id: "user-2", email: "x@y.z" }));
    expect(result?.formError).toBe("Could not save your profile. Please try again.");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows a retry message when the database fails", async () => {
    mocks.update.mockRejectedValue(new Error("db down"));
    const result = await updateProfileAction(undefined, form({ firstName: "Juan" }));
    expect(result).toMatchObject({ formError: "Could not save your profile. Please try again." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
