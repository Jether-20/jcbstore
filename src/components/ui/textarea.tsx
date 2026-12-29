"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const noSubscribe = () => () => {};

/**
 * A text area that keeps what was typed before React hydrated the page. React resets a
 * `<textarea>` with a default value when it hydrates (an `<input>` keeps its text), so on a slow
 * connection an early edit would be lost. Give it an `id`: the typed text is found by it.
 */
function Textarea({ id, className, ...props }: React.ComponentProps<"textarea"> & { id: string }) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  // True only while hydrating server HTML. On a client navigation the page being left can have a
  // text area with the same id, and its text must not be copied.
  const hydrating = React.useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
  // Read while rendering: React resets the element right after this, before any effect runs.
  const [typed] = React.useState(() => {
    if (!hydrating || typeof document === "undefined") return null;
    const element = document.getElementById(id);
    return element instanceof HTMLTextAreaElement ? element.value : null;
  });

  React.useLayoutEffect(() => {
    if (typed !== null && ref.current && ref.current.value !== typed) ref.current.value = typed;
  }, [typed]);

  return (
    <textarea
      ref={ref}
      id={id}
      data-slot="textarea"
      className={cn(
        "w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
