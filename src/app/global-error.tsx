"use client";

import { ErrorNotice } from "@/components/ErrorNotice";
import "./globals.css";

/** The root layout itself failed (for example its header): this replaces the whole page (TS-12b). */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <title>Something went wrong · JCBSTORE</title>
        <main className="px-4">
          <ErrorNotice error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}
