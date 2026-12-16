"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 3_000;
const MAX_TRIES = 40; // about 2 minutes

/** Re-renders the result page every few seconds until the order's status changes (docs/05 8.5). */
export function RefreshWhilePending() {
  const router = useRouter();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (tries >= MAX_TRIES) return;
    const timer = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [router, tries]);

  return tries >= MAX_TRIES ? (
    <p className="text-sm text-neutral-600">This is taking longer than usual. Refresh the page in a minute.</p>
  ) : null;
}
