import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { loginUrl } from "@/lib/validation/redirect";
import { REQUEST_PATH_HEADER } from "@/server/domain/access";

/**
 * First filter for protected areas (US-04). It only checks that a session cookie is present, so
 * logged-out visitors are sent to /login without rendering the page. It never touches the
 * database, so it cannot tell a valid session from an expired or forged cookie, and it knows
 * nothing about roles or profiles: every protected page, server action and route handler still
 * runs its own check (src/server/auth/session.ts and api.ts).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const path = `${pathname}${search}`;

  // Same cookiePrefix as src/lib/auth.ts. Also finds the __Secure- variant used over HTTPS.
  if (!getSessionCookie(request, { cookiePrefix: "jcb" })) {
    return NextResponse.redirect(new URL(loginUrl(path), request.url));
  }

  // Tell the server guards which page was asked for, so their login redirect can come back here.
  // Overwrites any value the client sent.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_PATH_HEADER, path);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  // docs/04-system-design.md section 6. Server actions post to the page they live on, so actions
  // on these pages pass through here too; actions elsewhere rely on their own guard.
  matcher: ["/account/:path*", "/checkout/:path*", "/merchant/:path*", "/affiliate/:path*", "/admin/:path*"],
};
