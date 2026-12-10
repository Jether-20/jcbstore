import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AFFILIATE_RULES, getActiveAffiliateByCode } from "@/lib/affiliate";

/**
 * Affiliate link: /r/CODE?to=/products/some-slug
 * Records the click, stores the code in a cookie (last click wins) and redirects.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/r/[code]">) {
  const { code } = await ctx.params;
  const to = request.nextUrl.searchParams.get("to") ?? "/";
  const destination = to.startsWith("/") && !to.startsWith("//") ? to : "/";
  const response = NextResponse.redirect(new URL(destination, request.url));

  const affiliate = await getActiveAffiliateByCode(code);
  if (!affiliate) return response;

  await prisma.referralClick.create({ data: { affiliateId: affiliate.id, landingPath: destination } });
  response.cookies.set(AFFILIATE_RULES.cookieName, affiliate.code, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AFFILIATE_RULES.cookieDays * 24 * 60 * 60,
  });
  return response;
}
