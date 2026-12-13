// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Profile picture processing and storage (US-03b) with real sharp; Vercel Blob is mocked.
const mocks = vi.hoisted(() => ({ put: vi.fn(), del: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@vercel/blob", () => ({ put: mocks.put, del: mocks.del }));

const { processAvatarImage, storeAvatarImage, deleteAvatarImage } = await import("@/server/images/avatar-images");

const USER = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";

const image = (width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg") =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 140, b: 90 } } })
    [format]()
    .toBuffer()
    .then((b) => new Uint8Array(b));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("processAvatarImage", () => {
  it.each(["jpeg", "png", "webp"] as const)("turns a %s into a square 512×512 WebP", async (format) => {
    const out = await processAvatarImage(await image(900, 600, format));
    expect(await sharp(out).metadata()).toMatchObject({ format: "webp", width: 512, height: 512 });
  });

  it("accepts exactly 256×256 and upscales it to 512×512", async () => {
    const out = await processAvatarImage(await image(256, 256));
    expect(await sharp(out).metadata()).toMatchObject({ width: 512, height: 512 });
  });

  it("rejects images smaller than 256×256", async () => {
    await expect(processAvatarImage(await image(400, 255))).rejects.toThrow("at least 256×256");
  });

  it("rejects files over 2 MB before decoding them", async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    await expect(processAvatarImage(big)).rejects.toThrow("at most 2 MB");
  });

  it("rejects SVG and GIF by their bytes", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(processAvatarImage(svg)).rejects.toThrow("Use a JPEG, PNG or WebP image.");
    const gif = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#fff" } })
      .gif()
      .toBuffer();
    await expect(processAvatarImage(new Uint8Array(gif))).rejects.toThrow("Use a JPEG, PNG or WebP image.");
  });
});

describe("storeAvatarImage and deleteAvatarImage", () => {
  it("puts the picture in the user's own Blob folder", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
    mocks.put.mockResolvedValue({ url: "https://x.public.blob.vercel-storage.com/avatars/a.webp" });
    await storeAvatarImage(USER, Buffer.from("webp"));
    const [path, , options] = mocks.put.mock.calls[0];
    expect(path).toMatch(new RegExp(`^avatars/${USER}/[0-9a-f-]{36}\\.webp$`));
    expect(options).toMatchObject({ access: "public", contentType: "image/webp", addRandomSuffix: false });
  });

  it("refuses in production without Blob", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    vi.stubEnv("NODE_ENV", "production");
    await expect(storeAvatarImage(USER, Buffer.from("webp"))).rejects.toThrow("not set up");
  });

  it("deletes a Blob picture", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
    const url = `https://x.public.blob.vercel-storage.com/avatars/${USER}/a.webp`;
    await deleteAvatarImage(url);
    expect(mocks.del).toHaveBeenCalledWith([url]);
  });

  it("deletes a local picture in development", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    const url = `/uploads/avatars/${USER}/00000000-0000-4000-8000-000000000000.webp`;
    const file = path.join(process.cwd(), "public", ...url.split("/").filter(Boolean));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "webp");
    await deleteAvatarImage(url);
    expect(existsSync(file)).toBe(false);
  });

  it("never deletes a local file outside public/uploads/avatars", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    await expect(deleteAvatarImage("/uploads/products/x/y.webp")).resolves.toBeUndefined();
    await expect(deleteAvatarImage("/uploads/avatars/../../package.json")).resolves.toBeUndefined();
    expect(mocks.del).not.toHaveBeenCalled();
  });
});
