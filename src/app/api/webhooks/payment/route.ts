import { handlePaymentWebhook } from "@/server/services/payment-webhook";
import { SIGNATURE_HEADER } from "@/server/payments/signature";

/**
 * Payment webhook (US-16, docs/04 4.1). Only signed events are accepted; the body is read as text so
 * the signature is checked against exactly what was sent. A payment provider such as PayMongo would
 * post here; the simulated GCash page calls the same handler in-process.
 */
/** Payment events are small; anything bigger is refused before it is read in full. */
const MAX_BODY_BYTES = 64 * 1024;

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return Response.json({ result: "rejected" }, { status: 413 });
  }
  const body = await request.text();
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) return Response.json({ result: "rejected" }, { status: 413 });

  const { status, result } = await handlePaymentWebhook(body, request.headers.get(SIGNATURE_HEADER));
  return Response.json({ result }, { status });
}
