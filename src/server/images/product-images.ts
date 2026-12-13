import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { del, put } from "@vercel/blob";
import { detectImageType, IMAGE_MAX_BYTES, IMAGE_MIN_SIDE, IMAGE_OUTPUT_SIDE } from "@/server/domain/image-type";

// Product images (US-08). Every upload is checked, decoded and re-encoded here, so what is stored
// is always a clean 1200×1200 WebP, whatever was sent.

/** About 40 megapixels: refuses "decompression bomb" files that are small but decode to huge images. */
const MAX_INPUT_PIXELS = 40_000_000;

export class ImageError extends Error {}

/** Check an upload and turn it into a square 1200×1200 WebP (center crop, quality 80). */
export async function processProductImage(bytes: Uint8Array): Promise<Buffer> {
  if (bytes.byteLength === 0) throw new ImageError("Choose an image to upload.");
  if (bytes.byteLength > IMAGE_MAX_BYTES) throw new ImageError("Use an image of at most 4 MB.");
  if (!detectImageType(bytes)) throw new ImageError("Use a JPEG, PNG or WebP image.");

  try {
    const image = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" });
    const { width = 0, height = 0 } = await image.metadata();
    if (Math.min(width, height) < IMAGE_MIN_SIDE) {
      throw new ImageError(`Use an image of at least ${IMAGE_MIN_SIDE}×${IMAGE_MIN_SIDE} pixels.`);
    }
    return await image
      .rotate() // follow the camera's orientation, then drop the metadata (location, device)
      .resize(IMAGE_OUTPUT_SIDE, IMAGE_OUTPUT_SIDE, { fit: "cover", position: "centre" })
      .webp({ quality: 80 })
      .toBuffer();
  } catch (err) {
    if (err instanceof ImageError) throw err;
    // Not decodable, truncated, or over the pixel limit.
    throw new ImageError("This image could not be read. Try another file.");
  }
}

// ---------------------------------------------------------------- storage

/** Blob credentials are set by connecting a Blob store to the Vercel project (`vercel env pull`). */
const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

const LOCAL_DIR = path.join(process.cwd(), "public", "uploads", "products");

/**
 * Store a processed image in the merchant's own folder and return its URL. Uses the Vercel Blob
 * store when it is connected; in local development without one, writes to public/uploads instead.
 */
export async function storeProductImage(merchantId: string, webp: Buffer): Promise<string> {
  const name = `${randomUUID()}.webp`;
  if (blobConfigured()) {
    const blob = await put(`products/${merchantId}/${name}`, webp, {
      access: "public",
      contentType: "image/webp",
      addRandomSuffix: false,
      cacheControlMaxAge: 60 * 60 * 24 * 365, // the name is random, so the file never changes
    });
    return blob.url;
  }
  if (process.env.NODE_ENV === "production") {
    throw new ImageError("Image upload is not set up yet. Please try again later.");
  }
  await mkdir(path.join(LOCAL_DIR, merchantId), { recursive: true });
  await writeFile(path.join(LOCAL_DIR, merchantId, name), webp);
  return `/uploads/products/${merchantId}/${name}`;
}

/**
 * Delete images that were removed from a product. Seeded /images/... files are never deleted.
 * Failures are logged, not thrown: a leftover file must not block saving the product.
 */
export async function deleteProductImages(urls: string[]): Promise<void> {
  const blobs = urls.filter((u) => u.startsWith("https://"));
  const locals = urls.filter((u) => u.startsWith("/uploads/products/"));
  try {
    if (blobs.length > 0 && blobConfigured()) await del(blobs);
    for (const url of locals) {
      const file = path.join(process.cwd(), "public", ...url.split("/").filter(Boolean));
      if (file.startsWith(LOCAL_DIR)) await unlink(file).catch(() => {});
    }
  } catch (err) {
    console.error("deleteProductImages failed", err);
  }
}
