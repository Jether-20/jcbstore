import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formFields } from "@/lib/validation/form-data";
import { formatPeso } from "@/server/domain/money";
import { requestPayout, type Payee, type RequestPayoutResult } from "@/server/services/payouts";

export type PayoutRequestState = { ok?: true; message?: string; error?: string } | undefined;

/** The one form field: the balance the payee confirmed, in centavos. */
const schema = z
  .object({
    expectedCentavos: z
      .string()
      .regex(/^\d{1,12}$/)
      .transform(Number),
  })
  .strict();

const ERRORS: Record<Extract<RequestPayoutResult, { ok: false }>["reason"], string> = {
  OPEN_REQUEST: "You already have a payout request waiting. You can request again after it is paid.",
  NOTHING_APPROVED: "You have no approved balance to request yet.",
  BALANCE_CHANGED:
    "Your approved balance changed since you opened this page. Refresh to see the new amount, then try again.",
  BELOW_MINIMUM: "Your approved balance is below the minimum payout. You can request once it reaches the minimum.",
  NOT_ALLOWED: "Could not request the payout. Please try again.",
};

/**
 * The payout request shared by the merchant and affiliate pages (US-30). The caller has already
 * checked the signed-in user and passes their own profile as the payee.
 */
export async function submitPayoutRequest(
  payee: Payee,
  userId: string,
  formData: FormData,
  pagePath: string,
): Promise<PayoutRequestState> {
  const parsed = schema.safeParse(formFields(formData));
  if (!parsed.success) return { error: ERRORS.BALANCE_CHANGED };

  let result: RequestPayoutResult;
  try {
    result = await requestPayout(payee, parsed.data.expectedCentavos);
  } catch (err) {
    console.error(JSON.stringify({ event: "payout.request_failed", userId, payeeType: payee.type }), err);
    return { error: ERRORS.NOT_ALLOWED };
  }
  if (!result.ok) return { error: ERRORS[result.reason] };

  // Audit line: who asked for how much. Ids and amounts only, no GCash number.
  console.info(
    JSON.stringify({
      event: "payout.requested",
      userId,
      payeeType: payee.type,
      payeeId: payee.id,
      payoutId: result.payoutId,
      amountCentavos: result.amountCentavos,
      items: result.items,
    }),
  );
  revalidatePath(pagePath);
  return {
    ok: true,
    message: `Payout of ${formatPeso(result.amountCentavos)} requested. We will send it to your GCash.`,
  };
}
