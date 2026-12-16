import { z } from "zod";

/**
 * A payment event (US-16): what a payment provider tells the app about a checkout. The simulated
 * GCash page sends `payment.paid` or `payment.failed`; `payment.expired` is accepted for providers
 * whose checkouts expire.
 */
export const paymentEventSchema = z.object({
  id: z.string().regex(/^evt_[A-Za-z0-9_-]{8,100}$/),
  type: z.enum(["payment.paid", "payment.failed", "payment.expired"]),
  data: z.object({ checkoutId: z.string().min(1).max(200) }),
  createdAt: z.iso.datetime(),
});

export type PaymentEvent = z.infer<typeof paymentEventSchema>;
export type PaymentEventType = PaymentEvent["type"];
