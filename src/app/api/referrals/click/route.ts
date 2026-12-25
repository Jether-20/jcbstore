import { cookies } from "next/headers";
import { z } from "zod";
import { REF_COOKIE, landingPath, parseRefCode } from "@/server/domain/referral";
import { ipHash, recordReferralClick, signRefCookie, visitorHash } from "@/server/services/referrals";
import { clientIp } from "@/server/services/login-throttle";
import { getSettings } from "@/lib/settings";

const bodySchema = z.object({ code: z.string().max(32), path: z.string().max(2048) }).strict();

const NO_CONTENT = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/referrals/click { code, path } (US-23, docs/04 4.2). Sent by ReferralTracker when a
 * page opens with `?ref=CODE`. A valid code of an approved affiliate is recorded (within the
 * daily limits) and saved in the signed jcb_ref cookie; the newest valid code wins, and an invalid code
 * never replaces a valid one. The answer is always 204; the cookie does show which codes are
 * approved, which is accepted, as codes are meant to be shared.
 */
export async function POST(request: Request) {
  // Only pages of this site send clicks. Browsers always set Origin on a cross-site POST.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return new Response(null, { status: 400 });
  }
  const code = parseRefCode(body.code);
  if (!code) return NO_CONTENT();

  try {
    const ip = clientIp(request.headers);
    const result = await recordReferralClick({
      code,
      visitor: visitorHash(ip, request.headers.get("user-agent")),
      ip: ipHash(ip),
      path: landingPath(body.path),
    });
    if (result.valid) {
      const { attributionDays } = await getSettings();
      (await cookies()).set(REF_COOKIE, signRefCookie(code, new Date()), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * attributionDays,
      });
    }
  } catch (error) {
    console.error("Referral click failed", error instanceof Error ? error.message : error);
  }
  return NO_CONTENT();
}
