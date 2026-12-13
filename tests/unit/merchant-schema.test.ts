import { describe, expect, it } from "vitest";
import { merchantApplicationSchema } from "@/lib/validation/merchant";

const VALID = {
  storeName: "Lola Nena's Kakanin",
  description: "Traditional Filipino rice cakes made by hand every morning.",
  contactNumber: "0917 123 4567",
  gcashNumber: "+63 918 765 4321",
};

const errors = (input: Record<string, string>) => {
  const r = merchantApplicationSchema.safeParse(input);
  if (r.success) return {};
  // The first message per field, as the action shows it.
  const first: Record<string, string> = {};
  for (const i of r.error.issues) first[String(i.path[0] ?? "_form")] ??= i.message;
  return first;
};

describe("merchantApplicationSchema", () => {
  it("accepts a full application and normalizes the numbers", () => {
    expect(merchantApplicationSchema.parse(VALID)).toEqual({
      storeName: "Lola Nena's Kakanin",
      description: "Traditional Filipino rice cakes made by hand every morning.",
      contactNumber: "09171234567",
      gcashNumber: "09187654321",
    });
  });

  it("uses the contact number for GCash when the box is checked", () => {
    const result = merchantApplicationSchema.parse({ ...VALID, gcashNumber: "", gcashSameAsContact: "on" });
    expect(result.gcashNumber).toBe("09171234567");
  });

  it("requires a GCash number when the box is not checked", () => {
    expect(errors({ ...VALID, gcashNumber: "" })).toEqual({ gcashNumber: "Enter your GCash number." });
  });

  it("cleans the store name and keeps line breaks in the description", () => {
    const result = merchantApplicationSchema.parse({
      ...VALID,
      storeName: "  Kape   Kalye ",
      description: "Line one of our story.  \r\n\r\n\r\n\r\n  Line two,   with spaces.",
    });
    expect(result.storeName).toBe("Kape Kalye");
    expect(result.description).toBe("Line one of our story.\n\nLine two, with spaces.");
  });

  it.each(["7 Brew", "Café Ñora", "Bake & Co.", "Sari-Sari Store!", "Kids’ Corner, Inc."])(
    "accepts the store name %j",
    (storeName) => {
      expect(errors({ ...VALID, storeName })).toEqual({});
    },
  );

  it("checks the store name", () => {
    expect(errors({ ...VALID, storeName: "  " }).storeName).toBe("Enter your store name.");
    expect(errors({ ...VALID, storeName: "A" }).storeName).toBe("Use at least 2 characters.");
    expect(errors({ ...VALID, storeName: "A".repeat(61) }).storeName).toBe("Use at most 60 characters.");
    for (const storeName of ["<script>alert(1)</script>", "Shop<b>", "-Dash", "Shop 🍪", "A/B"]) {
      expect(errors({ ...VALID, storeName }).storeName).toBe(
        "Start with a letter or number. Use letters, numbers, spaces and & - ' , . ! only.",
      );
    }
    expect(errors({ ...VALID, storeName: "日本の店" }).storeName).toBe(
      "Use at least one letter from A to Z or a number.",
    );
  });

  it("checks the description", () => {
    expect(errors({ ...VALID, description: " " }).description).toBe("Describe your store.");
    expect(errors({ ...VALID, description: "Too short." }).description).toBe("Use at least 20 characters.");
    expect(errors({ ...VALID, description: "a".repeat(501) }).description).toBe("Use at most 500 characters.");
    expect(errors({ ...VALID, description: "We sell <script>alert(1)</script> cakes." }).description).toBe(
      "Do not use < or > in the description.",
    );
    expect(errors({ ...VALID, description: "Tab\tand bell\u0007 characters here." }).description).toBe(
      "Do not use < or > in the description.",
    );
  });

  it("checks both numbers", () => {
    expect(errors({ ...VALID, contactNumber: "" }).contactNumber).toBe("Enter your contact number.");
    expect(errors({ ...VALID, contactNumber: "(02) 8123 4567" }).contactNumber).toBe(
      "Enter a mobile number like 0917 123 4567.",
    );
    expect(errors({ ...VALID, gcashNumber: "12345" }).gcashNumber).toBe("Enter a mobile number like 0917 123 4567.");
  });

  it("shows every field error at once", () => {
    expect(Object.keys(errors({ storeName: "", description: "", contactNumber: "", gcashNumber: "x" }))).toEqual([
      "storeName",
      "description",
      "contactNumber",
      "gcashNumber",
    ]);
  });

  it.each(["status", "slug", "userId", "rejectionReason"])("rejects the extra field %s", (field) => {
    expect(merchantApplicationSchema.safeParse({ ...VALID, [field]: "APPROVED" }).success).toBe(false);
  });
});
