import "server-only";
import { AVATAR_MAX_BYTES, AVATAR_MIN_SIDE, AVATAR_OUTPUT_SIDE } from "@/lib/avatar";
import { deleteImages, ImageError, processSquareImage, storeImage } from "@/server/images/square-image";

// Profile pictures (US-03b): a clean 512×512 WebP in the user's own folder.

export { ImageError };

const RULES = { maxBytes: AVATAR_MAX_BYTES, minSide: AVATAR_MIN_SIDE, outputSide: AVATAR_OUTPUT_SIDE };

/** Check an upload and turn it into a square 512×512 WebP (center crop, quality 80). */
export const processAvatarImage = (bytes: Uint8Array) => processSquareImage(bytes, RULES);

/** Store a processed picture in the user's own folder and return its URL. */
export const storeAvatarImage = (userId: string, webp: Buffer) => storeImage("avatars", userId, webp);

/** Delete an old picture. Callers pass only URLs that isOwnAvatarUrl accepted for this user. */
export const deleteAvatarImage = (url: string) => deleteImages("avatars", [url]);
