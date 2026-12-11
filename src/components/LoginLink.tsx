"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

function LoginButton({ href }: { href: string }) {
  return (
    <Button variant="ghost" asChild>
      <Link href={href}>Log in</Link>
    </Button>
  );
}

/** Log in link that brings the user back to the current page after login (US-02). */
function LoginLinkWithNext() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  // Already on a login/register page: keep its own `next` instead of pointing back at itself.
  if (pathname === "/login" || pathname === "/register") {
    return <LoginButton href={`/login${search ? `?${search}` : ""}`} />;
  }
  const current = `${pathname}${search ? `?${search}` : ""}`;
  return <LoginButton href={current === "/" ? "/login" : `/login?next=${encodeURIComponent(current)}`} />;
}

export function LoginLink() {
  // useSearchParams needs a Suspense boundary; the fallback is a plain link to /login.
  return (
    <Suspense fallback={<LoginButton href="/login" />}>
      <LoginLinkWithNext />
    </Suspense>
  );
}
