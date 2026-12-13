// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

// Image checks and storage (US-08) with real sharp; Vercel Blob is mocked.
const mocks = vi.hoisted(() => ({ put: vi.fn(), del: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@vercel/blob", () => ({ put: mocks.put, del: mocks.del }));

const { processProductImage, storeProductImage, deleteProductImages, ImageError } =
  await import("@/server/images/product-images");

const MERCHANT = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";

const image = (width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg") =>
  sharp({ create: { width, height, channels: 3, background: { r: 120, g: 60, b: 200 } } })
    [format]()
    .toBuffer()
    .then((b) => new Uint8Array(b));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});
afterEach(() => vi.unstubAllEnvs());

describe("processProductImage", () => {
  it.each(["jpeg", "png", "webp"] as const)("turns a %s into a square 1200×1200 WebP", async (format) => {
    const out = await processProductImage(await image(1600, 900, format));
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 1200, height: 1200 });
  });

  it("rejects images smaller than 800×800", async () => {
    await expect(processProductImage(await image(1000, 700))).rejects.toThrow("at least 800×800");
  });

  it("rejects files over 4 MB before decoding them", async () => {
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    await expect(processProductImage(big)).rejects.toThrow("at most 4 MB");
  });

  it("rejects files that are not JPEG, PNG or WebP by their bytes", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(processProductImage(svg)).rejects.toThrow("Use a JPEG, PNG or WebP image.");
    const gif = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#fff" } })
      .gif()
      .toBuffer();
    await expect(processProductImage(new Uint8Array(gif))).rejects.toThrow("Use a JPEG, PNG or WebP image.");
  });

  it("rejects a broken file that only starts like a JPEG", async () => {
    const fake = new Uint8Array(2000);
    fake.set([0xff, 0xd8, 0xff, 0xe0]);
    await expect(processProductImage(fake)).rejects.toThrow("could not be read");
  });

  it("rejects decompression bombs (too many pixels)", async () => {
    // 8000×8000 = 64 MP of one colour: a small PNG that decodes to a huge image.
    const bomb = await image(8000, 8000, "png");
    expect(bomb.byteLength).toBeLessThan(4 * 1024 * 1024);
    await expect(processProductImage(bomb)).rejects.toBeInstanceOf(ImageError);
  });

  it("rejects an empty file", async () => {
    await expect(processProductImage(new Uint8Array())).rejects.toThrow("Choose an image");
  });
});

describe("storeProductImage", () => {
  it("puts the file in the merchant's Blob folder when Blob is set up", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
    mocks.put.mockResolvedValue({ url: "https://x.public.blob.vercel-storage.com/products/a.webp" });
    const url = await storeProductImage(MERCHANT, Buffer.from("webp"));
    expect(url).toBe("https://x.public.blob.vercel-storage.com/products/a.webp");
    const [path, , options] = mocks.put.mock.calls[0];
    expect(path).toMatch(new RegExp(`^products/${MERCHANT}/[0-9a-f-]{36}\\.webp$`));
    expect(options).toMatchObject({ access: "public", contentType: "image/webp", addRandomSuffix: false });
  });

  it("refuses in production without Blob", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    vi.stubEnv("NODE_ENV", "production");
    await expect(storeProductImage(MERCHANT, Buffer.from("webp"))).rejects.toThrow("not set up");
    expect(mocks.put).not.toHaveBeenCalled();
  });
});

describe("deleteProductImages", () => {
  it("deletes Blob images but never the seeded files", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
    const blob = "https://x.public.blob.vercel-storage.com/products/a.webp";
    await deleteProductImages([blob, "/images/products/brew-haven-coffee/americano.webp"]);
    expect(mocks.del).toHaveBeenCalledWith([blob]);
  });

  it("does not throw when Blob fails (the product is already saved)", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
    mocks.del.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      deleteProductImages(["https://x.public.blob.vercel-storage.com/products/a.webp"]),
    ).resolves.toBeUndefined();
  });
});
