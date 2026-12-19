import { describe, expect, it } from "vitest";
import { bpsToInput, centavosToInput, formatPeso, parsePercentToBps, parsePesos } from "@/server/domain/money";

describe("formatPeso", () => {
  it("formats centavos as pesos", () => {
    expect(formatPeso(129900)).toBe("₱1,299.00");
  });

  it("formats zero", () => {
    expect(formatPeso(0)).toBe("₱0.00");
  });
});

describe("parsePesos (US-08)", () => {
  it.each([
    ["1299", 129900],
    ["1,299.50", 129950],
    ["99.9", 9990],
    ["99.90", 9990],
    ["₱ 99.05", 9905],
    [" 1 ", 100],
    ["PHP 250", 25000],
    ["999,999.99", 99_999_999],
    ["0.29", undefined],
  ])("%s → %s centavos", (input, centavos) => {
    const result = parsePesos(input);
    if (centavos === undefined) expect(result).toEqual({ error: "The price must be at least ₱1.00." });
    else expect(result).toEqual({ centavos });
  });

  it("never uses floating point (0.29, 1.15 and 4.35 stay exact)", () => {
    expect(parsePesos("1.15")).toEqual({ centavos: 115 });
    expect(parsePesos("4.35")).toEqual({ centavos: 435 });
    expect(parsePesos("1000.29")).toEqual({ centavos: 100029 });
  });

  it("rejects more than 2 decimal places", () => {
    expect(parsePesos("99.999")).toEqual({ error: "Use at most 2 decimal places." });
    expect(parsePesos("1.005")).toEqual({ error: "Use at most 2 decimal places." });
  });

  it.each(["", "   ", "₱"])("asks for a price when empty (%j)", (input) => {
    expect(parsePesos(input)).toEqual({ error: "Enter a price." });
  });

  it.each(["-1", "1e3", "abc", "12.", ".5", "1.2.3", "0x10", "Infinity", "1 000 000", "١٢٣"])("rejects %j", (input) => {
    expect(parsePesos(input)).toHaveProperty("error");
  });

  it("enforces ₱1.00 to ₱999,999.99", () => {
    expect(parsePesos("0")).toEqual({ error: "The price must be at least ₱1.00." });
    expect(parsePesos("0.99")).toEqual({ error: "The price must be at least ₱1.00." });
    expect(parsePesos("1000000")).toHaveProperty("error");
  });
});

describe("centavosToInput", () => {
  it.each([
    [129950, "1299.50"],
    [9905, "99.05"],
    [100, "1.00"],
  ])("%i → %s", (centavos, text) => {
    expect(centavosToInput(centavos)).toBe(text);
    expect(parsePesos(text)).toEqual({ centavos });
  });
});

describe("parsePercentToBps", () => {
  it.each([
    ["10", 1000],
    ["12.5", 1250],
    ["5 %", 500],
    ["30", 3000],
    ["0.1", 10],
    ["5.25", 525],
    ["0.05", 5],
    ["12.50", 1250],
  ])("%s → %i bps", (input, bps) => {
    expect(parsePercentToBps(input)).toEqual({ bps });
  });

  it.each(["", "12.555", "-5", "1e1", "abc", "1000"])("rejects %j", (input) => {
    expect(parsePercentToBps(input)).toHaveProperty("error");
  });

  it("round-trips with bpsToInput", () => {
    expect(bpsToInput(1000)).toBe("10");
    expect(bpsToInput(1250)).toBe("12.5");
    expect(bpsToInput(525)).toBe("5.25");
    expect(bpsToInput(5)).toBe("0.05");
    for (const bps of [1250, 525, 5, 0]) expect(parsePercentToBps(bpsToInput(bps))).toEqual({ bps });
  });
});
