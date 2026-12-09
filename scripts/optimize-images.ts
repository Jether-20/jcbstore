/**
 * One-off: optimize product images in public/images/products/.
 * Center-crops each image to 1:1, resizes to at most 1200x1200, converts it
 * to WebP (quality 80) with the same base name, verifies every new file opens,
 * then deletes the originals.
 *
 *   npx tsx scripts/optimize-images.ts
 */
import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.join(process.cwd(), "public", "images", "products");
const SOURCE_EXT = new Set([".jpg", ".jpeg", ".png", ".gif", ".tif", ".tiff", ".avif", ".bmp"]);
const MAX_SIZE = 1200;

async function listImages(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listImages(full)));
    else if (SOURCE_EXT.has(path.extname(entry.name).toLowerCase())) files.push(full);
  }
  return files;
}

const formatKB = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const formatMB = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

async function main() {
  const sources = await listImages(ROOT);
  if (sources.length === 0) {
    console.log("No source images found.");
    return;
  }

  let before = 0;
  let after = 0;
  const outputs: { source: string; output: string }[] = [];

  for (const source of sources) {
    const output = source.slice(0, -path.extname(source).length) + ".webp";
    const meta = await sharp(source).metadata();
    const side = Math.min(meta.width ?? MAX_SIZE, meta.height ?? MAX_SIZE, MAX_SIZE);

    await sharp(source)
      .rotate() // honor EXIF orientation before cropping
      .resize(side, side, { fit: "cover", position: "centre" })
      .webp({ quality: 80 })
      .toFile(output);

    const srcSize = (await stat(source)).size;
    const outSize = (await stat(output)).size;
    before += srcSize;
    after += outSize;
    outputs.push({ source, output });
    console.log(`${path.relative(ROOT, source)}: ${formatKB(srcSize)} -> ${formatKB(outSize)} (${side}x${side})`);
  }

  // Verify every new file opens and decodes as a square WebP before deleting anything.
  for (const { output } of outputs) {
    const { info } = await sharp(output).raw().toBuffer({ resolveWithObject: true });
    const meta = await sharp(output).metadata();
    if (meta.format !== "webp" || info.width !== info.height || info.width > MAX_SIZE) {
      throw new Error(`Verification failed for ${output}`);
    }
  }
  console.log(`\nVerified ${outputs.length} WebP files.`);

  for (const { source } of outputs) await unlink(source);
  console.log(`Deleted ${outputs.length} originals.`);

  console.log(`\nTotal before: ${formatMB(before)}`);
  console.log(`Total after:  ${formatMB(after)}`);
  console.log(`Saved:        ${formatMB(before - after)} (${((1 - after / before) * 100).toFixed(1)}%)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
