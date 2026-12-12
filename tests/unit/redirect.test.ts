import { describe, expect, it } from "vitest";
import { loginUrl, NEXT_PATH_MAX, nextPathField, safeNextPath } from "@/lib/validation/redirect";

describe("safeNextPath", () => {
  it.each([
    ["/", "/"],
    ["/products", "/products"],
    ["/products?page=2#top", "/products?page=2#top"],
    ["/account/orders/abc", "/account/orders/abc"],
  ])("keeps the local path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    ["protocol-relative", "//evil.com"],
    ["backslash", "/\\evil.com"],
    ["backslash after slash", "/\\/evil.com"],
    ["tab", "/\t/evil.com"],
    ["newline", "/\n/evil.com"],
    ["carriage return", "/\r/evil.com"],
    ["absolute https URL", "https://evil.com"],
    ["javascript URL", "javascript:alert(1)"],
    ["relative path", "products"],
    ["empty", ""],
  ])("rejects %s", (_label, input) => {
    expect(safeNextPath(input)).toBe("/");
  });

  it("rejects non-strings and values that are too long", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(["/a", "/b"])).toBe("/");
    expect(safeNextPath(`/${"a".repeat(NEXT_PATH_MAX)}`)).toBe("/");
  });

  it("normalizes dot segments without leaving the site", () => {
    expect(safeNextPath("/a/../b")).toBe("/b");
    expect(safeNextPath("/../../evil.com")).toBe("/evil.com");
  });

  it("is usable as a Zod field that never fails", () => {
    expect(nextPathField.parse("/\\evil.com")).toBe("/");
    expect(nextPathField.parse(undefined)).toBe("/");
    expect(nextPathField.parse("/cart")).toBe("/cart");
  });
});

describe("loginUrl", () => {
  it.each([
    ["/account", "/login?next=%2Faccount"],
    ["/admin/orders?page=2", "/login?next=%2Fadmin%2Forders%3Fpage%3D2"],
    ["/", "/login"],
    ["//evil.com", "/login"],
    ["https://evil.com/account", "/login"],
    [undefined, "/login"],
  ])("builds the login URL for %s", (next, expected) => {
    expect(loginUrl(next)).toBe(expected);
  });
});
