import { describe, expect, it } from "vitest";
import { initials, isOwnAvatarUrl } from "@/lib/avatar";

// Profile picture helpers (US-03b).
const ME = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const OTHER = "019b1d2e-3f40-7a5b-8c6d-999999999999";
const FILE = "0d6f5d1e-8b1a-4c1e-9a3b-2f4c5d6e7f80.webp";
const BLOB = "https://abc123.public.blob.vercel-storage.com";

describe("isOwnAvatarUrl", () => {
  it.each([`/uploads/avatars/${ME}/${FILE}`, `${BLOB}/avatars/${ME}/${FILE}`])("accepts %s", (url) => {
    expect(isOwnAvatarUrl(url, ME)).toBe(true);
  });

  it.each([
    ["no picture", null],
    ["empty", ""],
    ["another user's folder", `/uploads/avatars/${OTHER}/${FILE}`],
    ["another user's Blob folder", `${BLOB}/avatars/${OTHER}/${FILE}`],
    ["a product image", `/uploads/products/${ME}/${FILE}`],
    ["a seeded image", "/images/products/brew-haven-coffee/americano.webp"],
    ["path traversal", `/uploads/avatars/${ME}/../${OTHER}/${FILE}`],
    ["another site", `https://evil.example/avatars/${ME}/${FILE}`],
    ["a look-alike host", `https://public.blob.vercel-storage.com.evil.example/avatars/${ME}/${FILE}`],
    ["plain http", `http://abc123.public.blob.vercel-storage.com/avatars/${ME}/${FILE}`],
    ["a query string", `${BLOB}/avatars/${ME}/${FILE}?x=1`],
    ["the uploads path on Blob", `${BLOB}/uploads/avatars/${ME}/${FILE}`],
    ["not a WebP", `/uploads/avatars/${ME}/0d6f5d1e-8b1a-4c1e-9a3b-2f4c5d6e7f80.svg`],
    ["a protocol-relative URL", `//evil.example/avatars/${ME}/${FILE}`],
    ["a javascript URL", "javascript:alert(1)"],
  ])("rejects %s", (_, url) => {
    expect(isOwnAvatarUrl(url, ME)).toBe(false);
  });

  it("rejects everything for a user id that is not a UUID", () => {
    expect(isOwnAvatarUrl(`/uploads/avatars/.*/${FILE}`, ".*")).toBe(false);
  });
});

describe("initials", () => {
  it.each([
    ["Juan Dela Cruz", "JC"],
    ["Juan", "J"],
    ["  maria   clara ", "MC"],
    ["Ma. José Dela Cruz-O'Brien", "MC"],
    ["Ñoño Ébano", "ÑÉ"],
    ["", "?"],
    ["   ", "?"],
    ["- . -", "?"],
  ])("%j → %s", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
