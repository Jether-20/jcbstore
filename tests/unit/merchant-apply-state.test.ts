import { describe, expect, it } from "vitest";
import { canApply, merchantApplyState } from "@/server/domain/merchant";

describe("merchantApplyState", () => {
  it.each([
    [null, "apply", true],
    ["REJECTED", "reapply", true],
    ["PENDING", "pending", false],
    ["APPROVED", "approved", false],
    ["SUSPENDED", "suspended", false],
  ] as const)("a customer with profile %s → %s (may apply: %s)", (status, state, may) => {
    expect(merchantApplyState("CUSTOMER", status)).toBe(state);
    expect(canApply(merchantApplyState("CUSTOMER", status))).toBe(may);
  });

  it.each([null, "PENDING", "APPROVED", "REJECTED", "SUSPENDED"] as const)(
    "an admin never applies (profile %s)",
    (status) => {
      expect(merchantApplyState("ADMIN", status)).toBe("admin");
      expect(canApply("admin")).toBe(false);
    },
  );
});
