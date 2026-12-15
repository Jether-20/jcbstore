"use client";

import { Suspense } from "react";
import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { MAX_QUERY_LENGTH } from "@/server/domain/product-list";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Product search (US-11, docs/05 Store layout). Submits to /products?q=… with client-side
 * navigation; a new search covers all categories, so only `q` is sent.
 */
function Fields({ id, value, autoFocus }: { id: string; value: string; autoFocus?: boolean }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        Search products
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-600"
        aria-hidden
      />
      <Input
        // Remount when the search in the URL changes, so the box shows it.
        key={value}
        id={id}
        name="q"
        type="search"
        defaultValue={value}
        autoFocus={autoFocus}
        maxLength={MAX_QUERY_LENGTH}
        placeholder="Search products"
        autoComplete="off"
        className="h-10 rounded-md bg-white pl-9 text-base md:text-base"
      />
    </>
  );
}

/** The current search, shown in the box while on /products. */
function CurrentFields({ id, autoFocus }: { id: string; autoFocus?: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  return <Fields id={id} autoFocus={autoFocus} value={pathname === "/products" ? (params.get("q") ?? "") : ""} />;
}

export function SearchForm({ id, className, autoFocus }: { id: string; className?: string; autoFocus?: boolean }) {
  return (
    <Form action="/products" role="search" className={cn("relative", className)}>
      <Suspense fallback={<Fields id={id} value="" autoFocus={autoFocus} />}>
        <CurrentFields id={id} autoFocus={autoFocus} />
      </Suspense>
    </Form>
  );
}
