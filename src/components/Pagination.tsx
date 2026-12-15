import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageLinks } from "@/server/domain/pagination";
import { cn } from "@/lib/utils";

const ITEM = "inline-flex size-10 items-center justify-center rounded-md text-sm font-medium tabular-nums";
const LINK = cn(ITEM, "text-neutral-700 hover:bg-neutral-100");

/** Page links (US-10): ‹ 1 … 4 5 6 … 10 ›. Shows nothing when everything fits on one page. */
export function Pagination({
  page,
  pageCount,
  hrefFor,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
}) {
  if (pageCount <= 1) return null;

  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-center gap-1">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={LINK} aria-label="Previous page">
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
      ) : (
        <span className={cn(ITEM, "text-neutral-600 opacity-50")} aria-hidden>
          <ChevronLeft className="size-4" />
        </span>
      )}

      {pageLinks(page, pageCount).map((p, i) =>
        p === "gap" ? (
          <span key={`gap-${i}`} className={cn(ITEM, "text-neutral-600")} aria-hidden>
            …
          </span>
        ) : p === page ? (
          <span key={p} className={cn(ITEM, "bg-primary-50 text-primary-700")} aria-current="page">
            <span className="sr-only">Page </span>
            {p}
          </span>
        ) : (
          <Link key={p} href={hrefFor(p)} className={LINK}>
            <span className="sr-only">Page </span>
            {p}
          </Link>
        ),
      )}

      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} className={LINK} aria-label="Next page">
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span className={cn(ITEM, "text-neutral-600 opacity-50")} aria-hidden>
          <ChevronRight className="size-4" />
        </span>
      )}
    </nav>
  );
}
