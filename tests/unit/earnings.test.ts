import { describe, expect, it } from "vitest";
import { formatReturnWindow, isFastDelivery, returnWindowCutoff } from "@/server/domain/earnings";

// US-29: return window and fast-delivery rules.
const at = (iso: string) => new Date(iso);

describe("returnWindowCutoff (US-29)", () => {
  it("is exactly returnWindowDays before now", () => {
    expect(returnWindowCutoff(7, at("2026-12-19T03:00:00Z"))).toEqual(at("2026-12-12T03:00:00Z"));
    expect(returnWindowCutoff(0, at("2026-12-19T03:00:00Z"))).toEqual(at("2026-12-19T03:00:00Z"));
  });
});

describe("formatReturnWindow (US-44)", () => {
  it("reads one day as 24 hours, and more as days", () => {
    expect(formatReturnWindow(1)).toBe("24 hours");
    expect(formatReturnWindow(7)).toBe("7 days");
  });
});

describe("isFastDelivery (US-29)", () => {
  const shipped = at("2026-12-10T00:00:00Z");

  it("flags a delivery under 48 hours after shipping", () => {
    expect(isFastDelivery(shipped, at("2026-12-11T00:00:00Z"))).toBe(true);
    expect(isFastDelivery(shipped, at("2026-12-11T23:59:59Z"))).toBe(true);
  });

  it("does not flag 48 hours or more", () => {
    expect(isFastDelivery(shipped, at("2026-12-12T00:00:00Z"))).toBe(false);
    expect(isFastDelivery(shipped, at("2026-12-15T00:00:00Z"))).toBe(false);
  });

  it("does not flag missing dates", () => {
    expect(isFastDelivery(null, at("2026-12-12T00:00:00Z"))).toBe(false);
    expect(isFastDelivery(shipped, null)).toBe(false);
  });
});
