"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ImageOff, Search } from "lucide-react";
import type { ProductSuggestion } from "@/lib/products";
import { formatPeso } from "@/server/domain/money";
import { MAX_QUERY_LENGTH, productsHref } from "@/server/domain/product-list";
import { MIN_SUGGEST_LENGTH } from "@/server/domain/search";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Wait this long after the last key before asking for suggestions. */
const SUGGEST_DELAY_MS = 250;

type Suggestions = { q: string; products: ProductSuggestion[] };

/** The search as the server reads it: spaces collapsed and trimmed. */
const clean = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);

/**
 * The search box with live suggestions (US-11, US-11b). From 2 characters, and 250 ms after the
 * last key, the best matching products show under the box; a newer search cancels an older
 * request. ↑/↓ choose, Enter opens the chosen product (or searches), Esc closes the list.
 */
function Fields({ id, value }: { id: string; value: string }) {
  const router = useRouter();
  const [text, setText] = useState(value);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = clean(text);
  const enough = [...q].length >= MIN_SUGGEST_LENGTH;
  const listId = `${id}-suggestions`;

  // Text typed before React hydrated the page is in the box but not in the state, and the next
  // render would wipe it. Take it over once.
  useEffect(() => {
    const input = inputRef.current;
    if (!input || input.value === value) return;
    setText(input.value);
    setOpen(document.activeElement === input);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on mount; a new `value` remounts
  }, []);

  useEffect(() => {
    if (!enough) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { products } = (await response.json()) as { products: ProductSuggestion[] };
        setSuggestions({ q, products });
        setActive(-1);
      } catch {
        // Cancelled by a newer search, or offline: keep what is shown.
      }
    }, SUGGEST_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, enough]);

  // Older suggestions stay until newer ones arrive, so the list does not flicker while typing.
  const products = suggestions?.products ?? [];
  const shown = open && enough && suggestions !== null;
  const noMatch = suggestions?.q === q && products.length === 0;
  const seeAllIndex = products.length; // the "See all results" row comes after the products
  const optionId = (i: number) => `${listId}-${i}`;

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!shown) return setOpen(true);
      e.preventDefault();
      const last = noMatch ? -1 : seeAllIndex;
      setActive((i) => (e.key === "ArrowDown" ? (i >= last ? -1 : i + 1) : i <= -1 ? last : i - 1));
    } else if (e.key === "Enter") {
      setOpen(false);
      if (shown && active >= 0 && active < products.length) {
        e.preventDefault();
        router.push(`/products/${products[active].slug}`);
      }
      // Otherwise the form searches (also when "See all results" is chosen: same URL).
    } else if (e.key === "Escape" && shown) {
      // Close only the list (do not clear the box).
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div
      ref={boxRef}
      onBlur={(e) => {
        if (!boxRef.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Search products
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-600"
        aria-hidden
      />
      <Input
        ref={inputRef}
        id={id}
        name="q"
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        maxLength={MAX_QUERY_LENGTH}
        placeholder="Search products"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? optionId(active) : undefined}
        className="h-10 rounded-md bg-white pl-9 text-base md:text-base"
      />
      {shown && (
        <div
          className="absolute inset-x-0 top-full z-50 mt-1 overflow-hidden rounded-lg bg-white shadow-md"
          // Keep focus in the box while a row is pressed, so the list stays until the click lands.
          onMouseDown={(e) => e.preventDefault()}
        >
          {noMatch ? (
            <p className="px-4 py-3 text-sm text-neutral-600" role="status">
              No products match “{q}”.
            </p>
          ) : (
            <ul id={listId} role="listbox" aria-label="Product suggestions" className="py-1">
              {products.map((p, i) => (
                <li key={p.slug} role="presentation">
                  <Link
                    id={optionId(i)}
                    role="option"
                    aria-selected={active === i}
                    tabIndex={-1}
                    href={`/products/${p.slug}`}
                    onClick={() => setOpen(false)}
                    onMouseEnter={() => setActive(i)}
                    className={cn("flex items-center gap-3 px-3 py-2", active === i && "bg-neutral-100")}
                  >
                    <span className="relative size-10 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                      {p.imageUrl ? (
                        <Image
                          src={p.imageUrl}
                          alt=""
                          fill
                          sizes="40px"
                          className={cn("object-cover", !p.inStock && "opacity-60")}
                        />
                      ) : (
                        <ImageOff className="absolute inset-0 m-auto size-4 text-neutral-600" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-neutral-900">{p.name}</span>
                      <span className="block truncate text-xs text-neutral-600">
                        {p.storeName}
                        {!p.inStock && " · Out of stock"}
                      </span>
                    </span>
                    <span className="text-sm font-semibold text-neutral-900 tabular-nums">
                      {formatPeso(p.priceCentavos)}
                    </span>
                  </Link>
                </li>
              ))}
              <li role="presentation" className="border-t border-neutral-200">
                <Link
                  id={optionId(seeAllIndex)}
                  role="option"
                  aria-selected={active === seeAllIndex}
                  tabIndex={-1}
                  href={productsHref({ q })}
                  onClick={() => setOpen(false)}
                  onMouseEnter={() => setActive(seeAllIndex)}
                  className={cn(
                    "block px-3 py-2.5 text-sm font-medium text-primary-700",
                    active === seeAllIndex && "bg-neutral-100",
                  )}
                >
                  See all results for “{q}”
                </Link>
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** The current search, shown in the box while on /products. */
function CurrentFields({ id }: { id: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const value = pathname === "/products" ? (params.get("q") ?? "") : "";
  // Remount when the search in the URL changes, so the box shows it.
  return <Fields key={value} id={id} value={value} />;
}

/**
 * Product search (US-11, docs/05 Store layout). Submits to /products?q=… with client-side
 * navigation; a new search covers all categories, so only `q` is sent.
 *
 * No <Suspense> here: its fallback box was streamed first and then swapped for the real one, and
 * text typed in between was lost. `useSearchParams` does not need it, because the root layout reads
 * the session, so no page is prerendered.
 */
export function SearchForm({ id, className }: { id: string; className?: string }) {
  return (
    <Form action="/products" role="search" className={cn("relative", className)}>
      <CurrentFields id={id} />
    </Form>
  );
}
