"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { SearchForm } from "@/components/SearchForm";

const ICON_BUTTON =
  "flex size-10 items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-100 md:hidden";

/**
 * Mobile search (US-11, docs/05 Store layout): a search icon that opens the search box below the
 * header. It closes after a search (the URL changes), on Esc, and when the icon is pressed again.
 */
function MobileSearchPanel() {
  const pathname = usePathname();
  const params = useSearchParams();
  const url = `${pathname}?${params.toString()}`;
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(url);
  // The header stays mounted across client-side navigation, so close when the page changes.
  if (open && openedAt !== url) setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label="Search products"
        aria-expanded={open}
        aria-controls="mobile-search-panel"
        onClick={() => {
          setOpenedAt(url);
          setOpen((o) => !o);
        }}
      >
        <Search className="size-5" aria-hidden />
      </button>
      {open && (
        <div id="mobile-search-panel" className="absolute inset-x-0 top-16 border-b bg-white p-4 shadow-md md:hidden">
          <SearchForm id="mobile-search" autoFocus />
        </div>
      )}
    </>
  );
}

export function MobileSearch() {
  return (
    <Suspense
      fallback={
        <button type="button" className={ICON_BUTTON} aria-label="Search products" disabled>
          <Search className="size-5" aria-hidden />
        </button>
      }
    >
      <MobileSearchPanel />
    </Suspense>
  );
}
