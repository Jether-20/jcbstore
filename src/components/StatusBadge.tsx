import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** docs/05-ui-design.md 2.5: 50 background + 800 text. Status is never shown by color alone. */
const TONES = {
  warning: "bg-warning-50 text-warning-800",
  success: "bg-success-50 text-success-800",
  info: "bg-info-50 text-info-800",
  danger: "bg-danger-50 text-danger-800",
  neutral: "bg-neutral-100 text-neutral-700",
} as const;

export type BadgeTone = keyof typeof TONES;

const STATUS_TONES: Record<string, BadgeTone> = {
  PENDING: "warning",
  AWAITING_PAYMENT: "warning",
  REQUESTED: "warning",
  PAID: "success",
  APPROVED: "success",
  DELIVERED: "success",
  ACTIVE: "success",
  TO_SHIP: "info",
  SHIPPED: "info",
  CANCELLED: "danger",
  REJECTED: "danger",
  SUSPENDED: "danger",
  REVERSED: "danger",
  REFUNDED: "danger",
};

/** Colour for a status; unknown statuses are neutral. Works for "PAID" and legacy "paid". */
export function statusTone(status: string): BadgeTone {
  return STATUS_TONES[status.toUpperCase()] ?? "neutral";
}

/** Sentence case: "AWAITING_PAYMENT" → "Awaiting payment". */
export function statusLabel(status: string): string {
  const words = status.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A status pill. `label` replaces the default text, e.g. "Pending review" for a PENDING application. */
export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <Badge variant="secondary" className={cn("rounded-full font-medium", TONES[statusTone(status)], className)}>
      {label ?? statusLabel(status)}
    </Badge>
  );
}
