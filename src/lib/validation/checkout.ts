import { z } from "zod";
import { cleanLine, cleanText, phMobile, UNSAFE_TEXT } from "./merchant";

export const SHIPPING_NAME_MIN = 2;
export const SHIPPING_NAME_MAX = 100;
export const ADDRESS_MIN = 10;
export const ADDRESS_MAX = 300;

/**
 * Shipping details at checkout (US-14, FR-ORD-02). `.strict()` rejects any other field, so the form
 * can never send a price, total or user. `expectedTotal` is the total the customer saw, in centavos:
 * the order is made only if the server's total is still the same.
 */
export const checkoutSchema = z
  .object({
    shippingName: z
      .string()
      .transform(cleanLine)
      .pipe(
        z
          .string()
          .min(1, "Enter the full name of the receiver.")
          .min(SHIPPING_NAME_MIN, `Use at least ${SHIPPING_NAME_MIN} characters.`)
          .max(SHIPPING_NAME_MAX, `Use at most ${SHIPPING_NAME_MAX} characters.`)
          .refine((value) => !UNSAFE_TEXT.test(value), "Do not use < or > in the name."),
      ),
    shippingAddress: z
      .string()
      .transform(cleanText)
      .pipe(
        z
          .string()
          .min(1, "Enter the delivery address.")
          .min(ADDRESS_MIN, "Enter the full address: street, barangay, city and province.")
          .max(ADDRESS_MAX, `Use at most ${ADDRESS_MAX} characters.`)
          .refine((value) => !UNSAFE_TEXT.test(value), "Do not use < or > in the address."),
      ),
    shippingPhone: phMobile("Enter a mobile number for the courier."),
    expectedTotal: z.coerce.number().int().nonnegative(),
  })
  .strict();

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CheckoutField = "shippingName" | "shippingAddress" | "shippingPhone";
