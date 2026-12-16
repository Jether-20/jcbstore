import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton of the order list and detail (docs/05 Feedback: skeletons, not spinners). */
export default function OrdersLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only">Loading orders</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="hidden h-5 w-32 md:block" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
