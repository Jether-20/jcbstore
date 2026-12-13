import { beforeEach, describe, expect, it, vi } from "vitest";

// Profile picture actions (US-03b) with the session guard, Prisma, Better Auth, images and Next.js mocked.
const USER = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const OTHER = "019b1d2e-3f40-7a5b-8c6d-999999999999";
const NEW = `/uploads/avatars/${USER}/11111111-1111-4111-8111-111111111111.webp`;
const OLD = `/uploads/avatars/${USER}/22222222-2222-4222-8222-222222222222.webp`;

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  queryRaw: vi.fn(),
  update: vi.fn(),
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
  processAvatarImage: vi.fn(),
  storeAvatarImage: vi.fn(),
  deleteAvatarImage: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/db", () => {
  const tx = { $queryRaw: mocks.queryRaw, user: { update: mocks.update } };
  return { prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/images/avatar-images", () => {
  class ImageError extends Error {}
  return {
    ImageError,
    processAvatarImage: mocks.processAvatarImage,
    storeAvatarImage: mocks.storeAvatarImage,
    deleteAvatarImage: mocks.deleteAvatarImage,
  };
});

const { uploadAvatarAction, removeAvatarAction } = await import("@/app/account/profile/avatar-actions");
const { ImageError } = await import("@/server/images/avatar-images");

const form = (file?: File) => {
  const data = new FormData();
  if (file) data.set("image", file);
  return data;
};
const jpeg = (bytes = 10) => new File([new Uint8Array(bytes)], "me.jpg", { type: "image/jpeg" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: USER, name: "Juan Cruz" });
  mocks.queryRaw.mockResolvedValue([{ image: null }]);
  mocks.update.mockResolvedValue({});
  mocks.getSession.mockResolvedValue({});
  mocks.processAvatarImage.mockResolvedValue(Buffer.from("webp"));
  mocks.storeAvatarImage.mockResolvedValue(NEW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("uploadAvatarAction", () => {
  it("does nothing without a session (the guard redirects to login)", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(uploadAvatarAction(form(jpeg()))).rejects.toThrow("REDIRECT:/login");
    expect(mocks.requireUser).toHaveBeenCalledWith("/account/profile");
    expect(mocks.storeAvatarImage).not.toHaveBeenCalled();
  });

  it("stores the picture in the session user's folder and saves it on that user only", async () => {
    expect(await uploadAvatarAction(form(jpeg()))).toEqual({ ok: true });
    expect(mocks.storeAvatarImage).toHaveBeenCalledWith(USER, Buffer.from("webp"));
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: USER }, data: { image: NEW } });
    expect(mocks.deleteAvatarImage).not.toHaveBeenCalled();
    expect(mocks.getSession).toHaveBeenCalledWith(expect.objectContaining({ query: { disableCookieCache: true } }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("deletes the picture it replaced", async () => {
    mocks.queryRaw.mockResolvedValue([{ image: OLD }]);
    await uploadAvatarAction(form(jpeg()));
    expect(mocks.deleteAvatarImage).toHaveBeenCalledWith(OLD);
  });

  it("never deletes a replaced URL that is not this user's own upload", async () => {
    for (const old of [
      `/uploads/avatars/${OTHER}/22222222-2222-4222-8222-222222222222.webp`,
      "https://evil.example/a.webp",
    ]) {
      mocks.queryRaw.mockResolvedValue([{ image: old }]);
      await uploadAvatarAction(form(jpeg()));
    }
    expect(mocks.deleteAvatarImage).not.toHaveBeenCalled();
  });

  it("asks for a file when none is sent", async () => {
    expect(await uploadAvatarAction(form())).toEqual({ error: "Choose an image to upload." });
  });

  it("refuses files over 2 MB without reading them", async () => {
    expect(await uploadAvatarAction(form(jpeg(2 * 1024 * 1024 + 1)))).toEqual({
      error: "Use an image of at most 2 MB.",
    });
    expect(mocks.processAvatarImage).not.toHaveBeenCalled();
  });

  it("shows the image check's message", async () => {
    mocks.processAvatarImage.mockRejectedValue(new ImageError("Use a JPEG, PNG or WebP image."));
    expect(await uploadAvatarAction(form(jpeg()))).toEqual({ error: "Use a JPEG, PNG or WebP image." });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("deletes the new file again when saving fails", async () => {
    mocks.update.mockRejectedValue(new Error("db down"));
    expect(await uploadAvatarAction(form(jpeg()))).toEqual({ error: "Could not save the picture. Please try again." });
    expect(mocks.deleteAvatarImage).toHaveBeenCalledWith(NEW);
  });

  it("still succeeds when the session refresh fails", async () => {
    mocks.getSession.mockRejectedValue(new Error("network"));
    expect(await uploadAvatarAction(form(jpeg()))).toEqual({ ok: true });
  });
});

describe("removeAvatarAction", () => {
  it("clears the picture and deletes the old file", async () => {
    mocks.queryRaw.mockResolvedValue([{ image: OLD }]);
    expect(await removeAvatarAction()).toEqual({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: USER }, data: { image: null } });
    expect(mocks.deleteAvatarImage).toHaveBeenCalledWith(OLD);
  });

  it("does nothing without a session", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(removeAvatarAction()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("reports a failed save", async () => {
    mocks.update.mockRejectedValue(new Error("db down"));
    expect(await removeAvatarAction()).toEqual({ error: "Could not remove the picture. Please try again." });
    expect(mocks.deleteAvatarImage).not.toHaveBeenCalled();
  });
});
