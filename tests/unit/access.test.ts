import { describe, expect, it } from "vitest";
import { accessDecision, type Area, type ProfileStatus } from "@/server/domain/access";

// US-04: who may open /account, /admin, /merchant and /affiliate.
const customer = { role: "CUSTOMER" } as const;
const admin = { role: "ADMIN" } as const;
const areas: Area[] = ["account", "admin", "merchant", "affiliate"];

describe("accessDecision", () => {
  it.each(areas)("sends a guest on /%s to login", (area) => {
    expect(accessDecision(area, null)).toBe("login");
    expect(accessDecision(area, null, "APPROVED")).toBe("login");
  });

  it("lets any logged-in user into /account", () => {
    expect(accessDecision("account", customer)).toBe("allow");
    expect(accessDecision("account", admin)).toBe("allow");
  });

  it("lets only ADMIN into /admin and sends others home", () => {
    expect(accessDecision("admin", admin)).toBe("allow");
    expect(accessDecision("admin", customer)).toBe("home");
    // A profile never stands in for the role.
    expect(accessDecision("admin", customer, "APPROVED")).toBe("home");
  });

  describe.each(["merchant", "affiliate"] as const)("/%s", (area) => {
    it("allows an APPROVED profile", () => {
      expect(accessDecision(area, customer, "APPROVED")).toBe("allow");
    });

    it.each<ProfileStatus | null>([null, "PENDING", "REJECTED", "SUSPENDED"])(
      "sends a user with profile %s to /account",
      (status) => {
        expect(accessDecision(area, customer, status)).toBe("account");
      },
    );

    it("does not let ADMIN in without an approved profile", () => {
      expect(accessDecision(area, admin)).toBe("account");
    });
  });
});
