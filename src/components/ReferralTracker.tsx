"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * US-23 (docs/04 4.2): when a page opens with `?ref=CODE`, send the code to
 * /api/referrals/click and remove `ref` from the address bar, so a reload or a copied link does
 * not count again. Renders nothing.
 */
export function ReferralTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sent = useRef<string | null>(null);
  const code = searchParams.get("ref");

  useEffect(() => {
    if (!code) return;
    const key = `${pathname}?${code}`;
    // React runs effects twice in development; send each visit once.
    if (sent.current === key) return;
    sent.current = key;

    fetch("/api/referrals/click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, path: pathname }),
      keepalive: true,
    }).catch(() => {});

    const url = new URL(window.location.href);
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [code, pathname]);

  return null;
}
