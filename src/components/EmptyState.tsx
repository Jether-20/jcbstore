import type { LucideIcon } from "lucide-react";

/** Empty list (docs/05 Feedback): a simple icon, one sentence and, optionally, one action. */
export function EmptyState({
  icon: Icon,
  message,
  children,
}: {
  icon: LucideIcon;
  message: string;
  /** The one action, e.g. a button or link. */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <Icon className="size-8 text-neutral-600" aria-hidden />
      <p className="text-neutral-600">{message}</p>
      {children}
    </div>
  );
}
