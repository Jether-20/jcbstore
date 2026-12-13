import { describe, expect, it } from "vitest";
import { formatPhMobile, normalizePhMobile } from "@/server/domain/phone";

describe("normalizePhMobile", () => {
  it.each([
    "09171234567",
    "0917 123 4567",
    "0917-123-4567",
    "(0917) 123-4567",
    "0917.123.4567",
    "+639171234567",
    "+63 917 123 4567",
    "639171234567",
    "  09171234567  ",
  ])("accepts %j as 09171234567", (input) => {
    expect(normalizePhMobile(input)).toBe("09171234567");
  });

  it.each([
    ["", "empty"],
    ["0917123456", "10 digits"],
    ["091712345678", "12 digits"],
    ["9171234567", "no leading 0 or 63"],
    ["0817 123 4567", "not a 09 mobile"],
    ["(02) 8123 4567", "Manila landline"],
    ["+1 917 123 4567", "another country"],
    ["0917 ABC 4567", "letters"],
    ["0917/123/4567", "slashes"],
    ["+6309171234567", "both +63 and 0"],
  ])("rejects %j (%s)", (input) => {
    expect(normalizePhMobile(input)).toBeNull();
  });
});

describe("formatPhMobile", () => {
  it("groups an 11-digit mobile number", () => {
    expect(formatPhMobile("09171234567")).toBe("0917 123 4567");
  });

  it("leaves anything else as it is", () => {
    expect(formatPhMobile("12345")).toBe("12345");
  });
});
