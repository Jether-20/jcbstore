import { describe, expect, it } from "vitest";
import { ageOn, parseIsoDate, todayInManila } from "@/server/domain/age";

// US-03a: age is computed from the date of birth, never stored.
describe("ageOn", () => {
  it.each([
    ["1990-05-01", "2026-05-01", 36], // birthday today
    ["1990-05-01", "2026-04-30", 35], // day before
    ["1990-05-01", "2026-12-12", 36],
    ["2008-12-12", "2026-12-12", 18],
    ["2008-12-13", "2026-12-12", 17],
    ["2000-02-29", "2026-02-28", 25], // leap-day birthday counts on Mar 1
    ["2000-02-29", "2026-03-01", 26],
    ["2000-02-29", "2028-02-29", 28],
  ])("born %s, on %s → %i", (birth, today, age) => {
    expect(ageOn(birth, today)).toBe(age);
  });

  it("rejects non-dates", () => {
    expect(() => ageOn("2001-02-29", "2026-01-01")).toThrow();
  });
});

describe("parseIsoDate", () => {
  it("accepts real dates only", () => {
    expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseIsoDate("2023-02-29")).toBeNull();
    expect(parseIsoDate("2023-2-1")).toBeNull();
  });
});

describe("todayInManila", () => {
  it("uses Philippine time (UTC+8)", () => {
    expect(todayInManila(new Date("2026-12-11T15:59:59Z"))).toBe("2026-12-11");
    expect(todayInManila(new Date("2026-12-11T16:00:00Z"))).toBe("2026-12-12");
  });
});
