import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { del, put } from "@vercel/blob";
import { detectImageType } from "@/server/domain/image-type";

// Shared by product images (US-08) and profile pictures (US-03b). Every upload is checked, decoded
// and re-encoded here, so what is stored is always a clean square WebP, whatever was sent.

/** About 40 megapixels: refuses "decompression bomb" files that are small but decode to huge images. */
const MAX_INPUT_PIXELS = 40_000_000;

export class ImageError extends Error {}

export type SquareImageRules = { maxBytes: number; minSide: number; outputSide: number };

/** Check an upload and turn it into a square WebP (center crop, quality 80). */
export async function processSquareImage(bytes: Uint8Array, rules: SquareImageRules): Promise<Buffer> {
  if (bytes.byteLength === 0) throw new ImageError("Choose an image to upload.");
  if (bytes.byteLength > rules.maxBytes) {
    throw new ImageError(`Use an image of at most ${rules.maxBytes / (1024 * 1024)} MB.`);
  }
  if (!detectImageType(bytes)) throw new ImageError("Use a JPEG, PNG or WebP image.");

  try {
    const image = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" });
    const { width = 0, height = 0 } = await image.metadata();
    if (Math.min(width, height) < rules.minSide) {
      throw new ImageError(`Use an image of at least ${rules.minSide}×${rules.minSide} pixels.`);
    }
    return await image
      .rotate() // follow the camera's orientation, then drop the metadata (location, device)
      .resize(rules.outputSide, rules.outputSide, { fit: "cover", position: "centre" })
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

const UPLOADS = path.join(process.cwd(), "public", "uploads");

/**
 * Store a processed image under `<area>/<ownerId>/<random>.webp` and return its URL. Uses the Vercel
 * Blob store when it is connected; in local development without one, writes to public/uploads instead.
 */
export async function storeImage(area: string, ownerId: string, webp: Buffer): Promise<string> {
  const name = `${randomUUID()}.webp`;
  if (blobConfigured()) {
    const blob = await put(`${area}/${ownerId}/${name}`, webp, {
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
  await mkdir(path.join(UPLOADS, area, ownerId), { recursive: true });
  await writeFile(path.join(UPLOADS, area, ownerId, name), webp);
  return `/uploads/${area}/${ownerId}/${name}`;
}

/**
 * Delete uploaded images of one area. Anything else (seeded /images/... files) is never deleted.
 * Failures are logged, not thrown: a leftover file must not block a save that already happened.
 */
export async function deleteImages(area: string, urls: string[]): Promise<void> {
  const blobs = urls.filter((u) => u.startsWith("https://"));
  const locals = urls.filter((u) => u.startsWith(`/uploads/${area}/`));
  try {
    if (blobs.length > 0 && blobConfigured()) await del(blobs);
    const dir = path.join(UPLOADS, area);
    for (const url of locals) {
      const file = path.join(process.cwd(), "public", ...url.split("/").filter(Boolean));
      if (!file.startsWith(dir + path.sep)) continue;
      // Local files exist only in development. On Windows, `next dev` keeps a file it has served open,
      // so the delete fails with EBUSY and the file stays in the git-ignored folder: harmless.
      await rm(file, { force: true }).catch((err) => console.warn(`Could not delete ${url} (${err.code}).`));
    }
  } catch (err) {
    console.error(`deleteImages(${area}) failed`, err);
  }
}
