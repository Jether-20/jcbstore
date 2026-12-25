"use client";

import { ErrorNotice } from "@/components/ErrorNotice";

/** Any page that fails: the header and footer stay (TS-12b). */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorNotice error={error} retry={retry} />;
}
