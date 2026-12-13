// Profile pictures (US-03b, FR-AUTH-09). Pure helpers, safe to use on the server and in the browser.

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIN_SIDE = 256;
export const AVATAR_OUTPUT_SIDE = 512;
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

const FILE = "[0-9a-f-]{36}\\.webp";
const BLOB_HOST = ".public.blob.vercel-storage.com";

/**
 * True only for a picture this app stored for this user: `/uploads/avatars/<userId>/<uuid>.webp`
 * in development, or the same path on our public Vercel Blob store. Anything else (another user's
 * folder, another site, a product image) is never shown as an avatar and never deleted.
 */
export function isOwnAvatarUrl(url: string | null | undefined, userId: string): url is string {
  if (!url || !/^[0-9a-f-]{36}$/i.test(userId)) return false;
  const path = new RegExp(`^/(?:uploads/)?avatars/${userId}/${FILE}$`, "i");
  if (url.startsWith("/")) return url.startsWith("/uploads/") && path.test(url);
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      u.hostname.endsWith(BLOB_HOST) &&
      !u.search &&
      !u.hash &&
      !u.pathname.startsWith("/uploads/") &&
      path.test(u.pathname)
    );
  } catch {
    return false;
  }
}

/** One or two capital letters for a picture-less avatar: "Juan Dela Cruz" → "JC", "Juan" → "J". */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => /\p{L}|\p{N}/u.test(w));
  if (words.length === 0) return "?";
  const first = (w: string) => (w.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toLocaleUpperCase();
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1]);
}
