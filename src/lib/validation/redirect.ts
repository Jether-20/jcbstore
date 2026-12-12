import { z } from "zod";

export const NEXT_PATH_MAX = 512;
const BASE = "http://local.invalid";

/**
 * The `next` redirect target, limited to a path on this site. Anything else becomes "/".
 *
 * Browsers parse URLs with the WHATWG rules: `\` counts as `/` and tabs/newlines are removed, so
 * `/\evil.com` or `/\t/evil.com` would leave the site. Those are rejected first; then the value is
 * resolved against a dummy origin and must stay on it.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > NEXT_PATH_MAX) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}

/** Login page URL that brings the user back to `next` (a path on this site) after logging in. */
export function loginUrl(next: unknown): string {
  const path = safeNextPath(next);
  return path === "/" ? "/login" : `/login?next=${encodeURIComponent(path)}`;
}

/** Zod field for a form's hidden `next` input. Never fails: unsafe or missing values become "/". */
export const nextPathField = z.unknown().optional().transform(safeNextPath);
