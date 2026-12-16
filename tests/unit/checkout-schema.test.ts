import { describe, expect, it } from "vitest";
import { checkoutSchema } from "@/lib/validation/checkout";

// Shipping details at checkout (US-14, FR-ORD-02).
const valid = {
  shippingName: "  Juan   Dela Cruz ",
  shippingAddress: "123 Rizal St.,  Brgy. Lahug\r\nCebu City, Cebu",
  shippingPhone: "+63 917 123 4567",
  expectedTotal: "33000",
};
const errors = (input: Record<string, string>) => {
  const result = checkoutSchema.safeParse(input);
  const first: Record<string, string> = {};
  // The first message per field, like the checkout action shows.
  if (!result.success) for (const i of result.error.issues) first[String(i.path[0])] ??= i.message;
  return first;
};

describe("checkoutSchema", () => {
  it("cleans and accepts valid details", () => {
    expect(checkoutSchema.parse(valid)).toEqual({
      shippingName: "Juan Dela Cruz",
      shippingAddress: "123 Rizal St., Brgy. Lahug\nCebu City, Cebu",
      shippingPhone: "09171234567",
      expectedTotal: 33_000,
    });
  });

  it("requires every field", () => {
    expect(errors({ ...valid, shippingName: " ", shippingAddress: "", shippingPhone: "" })).toEqual({
      shippingName: "Enter the full name of the receiver.",
      shippingAddress: "Enter the delivery address.",
      shippingPhone: "Enter a mobile number for the courier.",
    });
  });

  it("refuses a short address, a bad phone and < or >", () => {
    expect(errors({ ...valid, shippingAddress: "Cebu" }).shippingAddress).toMatch(/full address/);
    expect(errors({ ...valid, shippingPhone: "032 123 4567" }).shippingPhone).toMatch(/mobile number/);
    expect(errors({ ...valid, shippingName: "<b>Juan</b>" }).shippingName).toMatch(/< or >/);
  });

  it("refuses extra fields and a bad total", () => {
    expect(checkoutSchema.safeParse({ ...valid, totalCentavos: "1" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, expectedTotal: "12.5" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, expectedTotal: "-1" }).success).toBe(false);
  });
});
