import "server-only";
import { IMAGE_MAX_BYTES, IMAGE_MIN_SIDE, IMAGE_OUTPUT_SIDE } from "@/server/domain/image-type";
import { deleteImages, ImageError, processSquareImage, storeImage } from "@/server/images/square-image";

// Product images (US-08): a clean 1200×1200 WebP in the merchant's own folder.

export { ImageError };

const RULES = { maxBytes: IMAGE_MAX_BYTES, minSide: IMAGE_MIN_SIDE, outputSide: IMAGE_OUTPUT_SIDE };

/** Check an upload and turn it into a square 1200×1200 WebP (center crop, quality 80). */
export const processProductImage = (bytes: Uint8Array) => processSquareImage(bytes, RULES);

/** Store a processed image in the merchant's own folder and return its URL. */
export const storeProductImage = (merchantId: string, webp: Buffer) => storeImage("products", merchantId, webp);

/** Delete images that were removed from a product. Seeded /images/... files are never deleted. */
export const deleteProductImages = (urls: string[]) => deleteImages("products", urls);
