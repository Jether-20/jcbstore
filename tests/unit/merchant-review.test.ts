import { describe, expect, it } from "vitest";
import { REVIEW_TRANSITIONS, reviewActionsFor } from "@/server/domain/merchant";
import { merchantReviewSchema } from "@/lib/validation/merchant-review";

const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const SEEN = "2026-12-13T10:00:00.123Z";

describe("review transitions", () => {
  it("allows only these status changes", () => {
    expect(REVIEW_TRANSITIONS).toEqual({
      approve: { from: "PENDING", to: "APPROVED", needsReason: false },
      reject: { from: "PENDING", to: "REJECTED", needsReason: true },
      suspend: { from: "APPROVED", to: "SUSPENDED", needsReason: true },
      reactivate: { from: "SUSPENDED", to: "APPROVED", needsReason: false },
    });
  });

  it.each([
    ["PENDING", ["approve", "reject"]],
    ["APPROVED", ["suspend"]],
    ["SUSPENDED", ["reactivate"]],
    ["REJECTED", []],
  ] as const)("a %s profile offers %j", (status, actions) => {
    expect(reviewActionsFor(status)).toEqual(actions);
  });
});

describe("merchantReviewSchema", () => {
  const reasonError = (action: string, reason?: string) => {
    const r = merchantReviewSchema.safeParse({
      id: ID,
      action,
      seen: SEEN,
      ...(reason === undefined ? {} : { reason }),
    });
    return r.success ? undefined : r.error.issues[0].message;
  };

  it("approves without a reason, ignoring one if sent", () => {
    expect(merchantReviewSchema.parse({ id: ID, action: "approve", seen: SEEN, reason: "whatever" })).toEqual({
      id: ID,
      action: "approve",
      seen: new Date(SEEN),
      reason: null,
    });
  });

  it("cleans the reason for reject and suspend", () => {
    const parsed = merchantReviewSchema.parse({
      id: ID,
      action: "reject",
      seen: SEEN,
      reason: "  Please add   photos.\r\n\r\n\r\nAnd a GCash number.  ",
    });
    expect(parsed.reason).toBe("Please add photos.\n\nAnd a GCash number.");
  });

  it.each(["reject", "suspend"])("%s needs a reason of 10 to 500 characters without < or >", (action) => {
    expect(reasonError(action)).toBe("Enter a reason.");
    expect(reasonError(action, "   ")).toBe("Enter a reason.");
    expect(reasonError(action, "Too short")).toBe("Use at least 10 characters.");
    expect(reasonError(action, "a".repeat(501))).toBe("Use at most 500 characters.");
    expect(reasonError(action, "<script>alert(1)</script>")).toBe("Do not use < or > in the reason.");
    expect(reasonError(action, "Store name looks copied.")).toBeUndefined();
  });

  it("rejects a bad id, action or date, and extra fields", () => {
    expect(merchantReviewSchema.safeParse({ id: "1 OR 1=1", action: "approve", seen: SEEN }).success).toBe(false);
    expect(merchantReviewSchema.safeParse({ id: ID, action: "delete", seen: SEEN }).success).toBe(false);
    expect(merchantReviewSchema.safeParse({ id: ID, action: "approve", seen: "yesterday" }).success).toBe(false);
    expect(merchantReviewSchema.safeParse({ id: ID, action: "approve", seen: SEEN, status: "APPROVED" }).success).toBe(
      false,
    );
  });
});
