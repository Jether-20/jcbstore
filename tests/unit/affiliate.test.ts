import { describe, expect, it } from "vitest";
import {
  affiliateApplyState,
  canApply,
  codeBase,
  commissionPerUnit,
  commissionRanges,
  conversionRate,
  earningTotals,
  nextReferralCode,
  productSummary,
  referralLink,
} from "@/server/domain/affiliate";
import { affiliateApplicationSchema } from "@/lib/validation/affiliate";

describe("affiliateApplyState (US-20)", () => {
  it("lets a customer without a profile apply", () => {
    expect(affiliateApplyState("CUSTOMER", null)).toBe("apply");
    expect(canApply("apply")).toBe(true);
  });

  it("lets a rejected affiliate apply again", () => {
    expect(affiliateApplyState("CUSTOMER", "REJECTED")).toBe("reapply");
    expect(canApply("reapply")).toBe(true);
  });

  it.each([
    ["PENDING", "pending"],
    ["APPROVED", "approved"],
    ["SUSPENDED", "suspended"],
  ] as const)("does not let a %s affiliate apply", (status, state) => {
    expect(affiliateApplyState("CUSTOMER", status)).toBe(state);
    expect(canApply(state)).toBe(false);
  });

  it("never lets an admin apply", () => {
    expect(affiliateApplyState("ADMIN", null)).toBe("admin");
    expect(canApply("admin")).toBe(false);
  });
});

describe("commissionRanges", () => {
  it("gives the lowest and highest rate per category, sorted by name", () => {
    expect(
      commissionRanges([
        { category: "Tech Accessories", commissionRateBps: 500 },
        { category: "Coffee", commissionRateBps: 1200 },
        { category: "Coffee", commissionRateBps: 1000 },
        { category: "Coffee", commissionRateBps: 1100 },
      ]),
    ).toEqual([
      ["Coffee", { minBps: 1000, maxBps: 1200 }],
      ["Tech Accessories", { minBps: 500, maxBps: 500 }],
    ]);
  });

  it("is empty without products", () => {
    expect(commissionRanges([])).toEqual([]);
  });
});

const VALID = {
  promotionNote: "  I share coffee finds on my   Facebook page.  ",
  gcashNumber: "+63 917 123 4567",
  acceptRules: "on",
};

const errors = (input: Record<string, string>) => {
  const r = affiliateApplicationSchema.safeParse(input);
  if (r.success) return {};
  const first: Record<string, string> = {};
  for (const i of r.error.issues) first[String(i.path[0] ?? "_form")] ??= i.message;
  return first;
};

describe("affiliateApplicationSchema", () => {
  it("accepts an application, cleans the note and normalizes the number", () => {
    expect(affiliateApplicationSchema.parse(VALID)).toEqual({
      promotionNote: "I share coffee finds on my Facebook page.",
      gcashNumber: "09171234567",
    });
  });

  it("requires every field and the program rules", () => {
    expect(errors({ promotionNote: "", gcashNumber: "" })).toEqual({
      promotionNote: "Tell us how you will promote JCBSTORE.",
      gcashNumber: "Enter your GCash number.",
      acceptRules: "Accept the program rules to apply.",
    });
  });

  it("checks the note length (20 to 500 characters)", () => {
    expect(errors({ ...VALID, promotionNote: "Facebook" })).toEqual({ promotionNote: "Use at least 20 characters." });
    expect(errors({ ...VALID, promotionNote: "a".repeat(501) })).toEqual({
      promotionNote: "Use at most 500 characters.",
    });
    expect(errors({ ...VALID, promotionNote: "a".repeat(500) })).toEqual({});
  });

  it("refuses < and > in the note", () => {
    expect(errors({ ...VALID, promotionNote: "<script>alert(1)</script> on my page" })).toEqual({
      promotionNote: "Do not use < or > in your note.",
    });
  });

  it("refuses a number that is not a Philippine mobile number", () => {
    expect(errors({ ...VALID, gcashNumber: "02 8123 4567" })).toEqual({
      gcashNumber: "Enter a mobile number like 0917 123 4567.",
    });
  });

  it("refuses any value but 'on' for the rules and any extra field", () => {
    expect(errors({ ...VALID, acceptRules: "yes" })).toEqual({ acceptRules: "Accept the program rules to apply." });
    expect(affiliateApplicationSchema.safeParse({ ...VALID, status: "APPROVED" }).success).toBe(false);
    expect(affiliateApplicationSchema.safeParse({ ...VALID, code: "MARIA01" }).success).toBe(false);
  });
});

describe("codeBase (US-21)", () => {
  it("uses the first name in capitals", () => {
    expect(codeBase("Maria")).toBe("MARIA");
  });

  it("removes accents, spaces and other characters", () => {
    expect(codeBase("José")).toBe("JOSE");
    expect(codeBase("Ma. Theresa")).toBe("MATHERES");
    expect(codeBase("Niño-Jun")).toBe("NINOJUN");
  });

  it("keeps at most 8 letters", () => {
    expect(codeBase("Christopherson")).toBe("CHRISTOP");
  });

  it("uses AFF when no letter A–Z is left", () => {
    expect(codeBase("李")).toBe("AFF");
    expect(codeBase("")).toBe("AFF");
  });
});

describe("nextReferralCode (US-21)", () => {
  it("starts at 01", () => {
    expect(nextReferralCode("MARIA", [])).toBe("MARIA01");
  });

  it("takes the lowest free number", () => {
    expect(nextReferralCode("MARIA", ["MARIA01", "MARIA02", "MARIA04"])).toBe("MARIA03");
  });

  it("ignores codes of a longer base", () => {
    expect(nextReferralCode("ANA", ["ANABEL01", "ANA01"])).toBe("ANA02");
  });

  it("goes past 99", () => {
    const taken = Array.from({ length: 99 }, (_, i) => `JUAN${String(i + 1).padStart(2, "0")}`);
    expect(nextReferralCode("JUAN", taken)).toBe("JUAN100");
  });
});

describe("referralLink (US-22)", () => {
  it("builds the store link", () => {
    expect(referralLink("https://jcbstore.vercel.app", "/", "MARIA01")).toBe(
      "https://jcbstore.vercel.app/?ref=MARIA01",
    );
  });

  it("builds a product link", () => {
    expect(referralLink("http://localhost:3000", "/products/ube-cheesecake", "JUAN02")).toBe(
      "http://localhost:3000/products/ube-cheesecake?ref=JUAN02",
    );
  });
});

describe("commissionPerUnit (US-22)", () => {
  it("is the price times the rate", () => {
    // ₱950.00 at 10% → ₱95.00
    expect(commissionPerUnit(95_000, 1000)).toBe(9_500);
  });

  it("rounds down to the centavo", () => {
    // ₱1,890.00 at 5% = ₱94.50; ₱1.99 at 12.5% = 24.875 centavos → 24
    expect(commissionPerUnit(189_000, 500)).toBe(9_450);
    expect(commissionPerUnit(199, 1250)).toBe(24);
  });
});

describe("conversionRate (US-25)", () => {
  it("is 0% with no clicks or no orders", () => {
    expect(conversionRate(0, 0)).toBe("0%");
    expect(conversionRate(3, 0)).toBe("0%");
    expect(conversionRate(0, 248)).toBe("0%");
  });

  it("is referred orders ÷ clicks with one decimal (docs/05 8.7: 12 of 248 → 4.8%)", () => {
    expect(conversionRate(12, 248)).toBe("4.8%");
    expect(conversionRate(1, 4)).toBe("25%");
    expect(conversionRate(1, 3)).toBe("33.3%");
  });

  it("may pass 100% when a cookie buys more than once", () => {
    expect(conversionRate(3, 2)).toBe("150%");
  });
});

describe("productSummary (US-25)", () => {
  it("shows the first product and how many more", () => {
    expect(productSummary("Ube Cheesecake", 1)).toBe("Ube Cheesecake");
    expect(productSummary("Ube Cheesecake", 3)).toBe("Ube Cheesecake + 2 more");
    expect(productSummary(undefined, 0)).toBe("—");
  });
});

describe("earningTotals (US-25)", () => {
  it("fills every status and treats a missing sum as 0", () => {
    expect(
      earningTotals([
        { status: "PENDING", amountCentavos: 9_500 },
        { status: "PAID", amountCentavos: null },
      ]),
    ).toEqual({ PENDING: 9_500, APPROVED: 0, PAID: 0, REVERSED: 0 });
  });
});
