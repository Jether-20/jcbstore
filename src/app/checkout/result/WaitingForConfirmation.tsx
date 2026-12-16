"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, LoaderCircle } from "lucide-react";

const EVERY_MS = 3_000;
const MAX_TRIES = 40; // about 2 minutes

/**
 * The "Waiting for confirmation" state (docs/05 8.5). Re-renders the page every few seconds until the
 * order's status changes; after about 2 minutes it stops, and the spinner stops with it.
 */
export function WaitingForConfirmation({ orderNumber }: { orderNumber: string }) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const gaveUp = tries >= MAX_TRIES;

  useEffect(() => {
    if (gaveUp) return;
    const timer = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [router, tries, gaveUp]);

  return (
    <>
      {gaveUp ? (
        <Clock className="mx-auto size-10 text-neutral-600" aria-hidden />
      ) : (
        <LoaderCircle className="mx-auto size-10 animate-spin text-neutral-600" aria-hidden />
      )}
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-neutral-900">Waiting for confirmation</h1>
        <p className="text-neutral-600">
          Confirming your GCash payment for order{" "}
          <span className="font-medium whitespace-nowrap text-neutral-900 tabular-nums">{orderNumber}</span>
          {gaveUp ? "." : "…"}
        </p>
      </div>
      {gaveUp && (
        <p className="text-sm text-neutral-600">This is taking longer than usual. Refresh the page in a minute.</p>
      )}
    </>
  );
}
