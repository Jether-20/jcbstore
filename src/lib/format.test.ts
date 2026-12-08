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
  it("accepts positive integers", () => {
    expect(parseId("42")).toBe(42);
  });

  it("rejects zero, negatives, decimals and junk", () => {
    expect(parseId("0")).toBeNull();
    expect(parseId("-1")).toBeNull();
    expect(parseId("1.5")).toBeNull();
    expect(parseId("abc")).toBeNull();
  });
});
