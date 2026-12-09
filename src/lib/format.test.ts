import { describe, expect, it } from "vitest";
import { formatPeso, parseId } from "./format";

describe("formatPeso", () => {
  it("formats centavos as pesos", () => {
    expect(formatPeso(150050)).toBe("₱1,500.50");
  });

  it("formats zero", () => {
    expect(formatPeso(0)).toBe("₱0.00");
  });
});

describe("parseId", () => {
  it("accepts UUIDs", () => {
    expect(parseId("0193b6f2-7c1a-7d4e-9f00-1a2b3c4d5e6f")).toBe("0193b6f2-7c1a-7d4e-9f00-1a2b3c4d5e6f");
  });

  it("rejects integers, junk and non-strings", () => {
    expect(parseId("42")).toBeNull();
    expect(parseId("abc")).toBeNull();
    expect(parseId("0193b6f2-7c1a-7d4e-9f00-1a2b3c4d5e6")).toBeNull();
    expect(parseId(null)).toBeNull();
  });
});
