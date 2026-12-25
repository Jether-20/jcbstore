"use client";

import { useEffect } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * What a visitor sees when a page fails (TS-12b). Shows only the digest, which finds the error in the
 * server logs, never the error message.
 */
export function ErrorNotice({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <CircleAlert className="size-10 text-danger-600" aria-hidden />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-neutral-900">Something went wrong</h1>
        <p className="text-neutral-600">
          The page could not be loaded. Please try again. If you were paying or saving something, check whether it went
          through before you do it again.
        </p>
        {digest && <p className="text-xs text-neutral-600">Error code: {digest}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => retry()}>Try again</Button>
        <Button asChild variant="outline">
          {/* A full page load on purpose: it starts clean after an error. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">Back to home</a>
        </Button>
      </div>
    </div>
  );
}
