"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { Toaster as Sonner } from "sonner";

// docs/05-ui-design.md: toasts bottom-right on desktop, top on mobile; success / danger styles
// (section 2.4 semantic colors); auto-hide after 4 s.
const MOBILE = "(max-width: 639px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(MOBILE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useIsMobile() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE).matches,
    () => false,
  );
}

// Sonner's rich colors, mapped to the semantic tokens in globals.css.
const colors = {
  "--success-bg": "var(--success-50)",
  "--success-border": "var(--success-600)",
  "--success-text": "var(--success-800)",
  "--error-bg": "var(--danger-50)",
  "--error-border": "var(--danger-600)",
  "--error-text": "var(--danger-800)",
} as CSSProperties;

export function Toaster() {
  const isMobile = useIsMobile();
  return (
    <Sonner
      position={isMobile ? "top-center" : "bottom-right"}
      duration={4000}
      richColors
      style={colors}
      icons={{ success: <CircleCheck className="size-4" />, error: <CircleAlert className="size-4" /> }}
      toastOptions={{ className: "font-sans text-sm" }}
    />
  );
}
