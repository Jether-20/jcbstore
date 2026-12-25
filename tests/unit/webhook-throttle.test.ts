import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { MAX_REJECTED_PER_MINUTE, countRejectedWebhook, isWebhookBlocked } =
  await import("@/server/services/webhook-throttle");

describe("webhook throttle (TS-12b)", () => {
  it("blocks only the IP with too many refused requests, for the rest of the minute", () => {
    const now = 1_000_000;
    for (let i = 0; i < MAX_REJECTED_PER_MINUTE; i++) {
      expect(isWebhookBlocked("a", now)).toBe(false);
      countRejectedWebhook("a", now);
    }
    expect(isWebhookBlocked("a", now + 59_999)).toBe(true);
    expect(isWebhookBlocked("b", now)).toBe(false);
    expect(isWebhookBlocked("a", now + 60_000)).toBe(false);
  });

  it("never blocks a request without an IP", () => {
    for (let i = 0; i < 50; i++) countRejectedWebhook(null, 9_000_000);
    expect(isWebhookBlocked(null, 9_000_000)).toBe(false);
  });
});
