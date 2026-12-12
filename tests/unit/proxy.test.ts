import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "@/proxy";

// US-04: src/proxy.ts only checks for a session cookie; roles are checked on the server.
function request(path: string, cookie?: string) {
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: cookie ? { cookie } : {},
  });
}

describe("proxy", () => {
  it("sends a visitor with no session cookie to login, keeping the page as next", () => {
    const res = proxy(request("/admin/orders?page=2"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fadmin%2Forders%3Fpage%3D2");
  });

  it("ignores cookies that are not the session cookie", () => {
    const res = proxy(request("/account", "better-auth.session_token=x; jcb.other=y"));
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?next=%2Faccount");
  });

  it.each(["jcb.session_token=abc", "__Secure-jcb.session_token=abc"])(
    "lets a request with %s through and passes the requested path to the server",
    (cookie) => {
      const res = proxy(request("/merchant/products?x=1", cookie));
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.headers.get("x-middleware-request-x-jcb-path")).toBe("/merchant/products?x=1");
    },
  );

  it("covers exactly the protected areas", () => {
    expect(config.matcher).toEqual([
      "/account/:path*",
      "/checkout/:path*",
      "/merchant/:path*",
      "/affiliate/:path*",
      "/admin/:path*",
    ]);
  });
});
