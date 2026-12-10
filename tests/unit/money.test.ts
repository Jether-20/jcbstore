import { describe, expect, it } from "vitest";
import { formatPeso } from "@/server/domain/money";

describe("formatPeso", () => {
  it("formats centavos as pesos", () => {
    expect(formatPeso(129900)).toBe("₱1,299.00");
  });

  it("formats zero", () => {
    expect(formatPeso(0)).toBe("₱0.00");
  });
});
