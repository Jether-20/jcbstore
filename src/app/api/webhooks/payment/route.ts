import { handlePaymentWebhook } from "@/server/services/payment-webhook";
import { SIGNATURE_HEADER } from "@/server/payments/signature";

/**
 * Payment webhook (US-16, docs/04 4.1). Only signed events are accepted; the body is read as text so
 * the signature is checked against exactly what was sent. A payment provider such as PayMongo would
 * post here; the simulated GCash page calls the same handler in-process.
 */
export async function POST(request: Request) {
  const { status, result } = await handlePaymentWebhook(await request.text(), request.headers.get(SIGNATURE_HEADER));
  return Response.json({ result }, { status });
}
