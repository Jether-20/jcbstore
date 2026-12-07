import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { AFFILIATE_RULES, getActiveAffiliateByCode, isValidCodeFormat } from "@/lib/affiliate";

/**
 * Affiliate link: /r/CODE?to=/products/some-slug
 * Records the click, stores the code in a cookie (last click wins) and redirects.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/r/[code]">) {
  const { code } = await ctx.params;
  const to = request.nextUrl.searchParams.get("to") ?? "/";
  const destination = to.startsWith("/") && !to.startsWith("//") ? to : "/";
  const response = NextResponse.redirect(new URL(destination, request.url));

  if (!isValidCodeFormat(code)) return response;
  const affiliate = getActiveAffiliateByCode(code);
  if (!affiliate) return response;

  getDb().prepare("INSERT INTO referral_clicks (affiliate_id, landing_path) VALUES (?, ?)").run(affiliate.id, destination);
  response.cookies.set(AFFILIATE_RULES.cookieName, affiliate.code, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AFFILIATE_RULES.cookieDays * 24 * 60 * 60,
  });
  return response;
}
