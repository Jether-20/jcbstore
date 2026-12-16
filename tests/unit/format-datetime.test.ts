import { describe, expect, it } from "vitest";
import { formatDateTime } from "@/lib/format";

// Order dates are shown in Philippine time (US-17).
describe("formatDateTime", () => {
  it("shows the date and time in the Philippines", () => {
    expect(formatDateTime(new Date("2026-12-16T15:16:00Z"))).toBe("Dec 16, 2026, 11:16 PM");
    // 16:30 UTC is already the next day in Manila.
    expect(formatDateTime(new Date("2026-12-16T16:30:00Z"))).toBe("Dec 17, 2026, 12:30 AM");
  });
});
