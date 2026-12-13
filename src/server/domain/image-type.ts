/**
 * The real type of an uploaded image, from its first bytes (US-08). The file name and the
 * browser's content type are never trusted. Only JPEG, PNG and WebP are allowed; SVG (which can
 * hold scripts), GIF and everything else give null.
 *
 * Pure function: fully unit-tested (tests/unit/image-type.test.ts).
 */
export type ImageType = "jpeg" | "png" | "webp";

export function detectImageType(bytes: Uint8Array): ImageType | null {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0xff, 0xd8, 0xff])) return "jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  // "RIFF" <4 bytes size> "WEBP"
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return null;
}

export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const IMAGE_MIN_SIDE = 800;
export const IMAGE_OUTPUT_SIDE = 1200;
