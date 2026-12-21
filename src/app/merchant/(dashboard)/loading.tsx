import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton of the merchant dashboard (US-28; docs/05 Feedback: skeletons, not spinners): 2 + 4 stat
 * cards and five order rows. In a route group so the other merchant pages keep their own loading.
 */
export default function MerchantDashboardLoading() {
  const card = (i: number) => <Skeleton key={i} className="h-24 rounded-xl" />;
  return (
    <div className="space-y-8" aria-busy="true">
      <span className="sr-only">Loading dashboard</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1].map(card)}</div>
      <div className="space-y-3">
        <Skeleton className="h-6 w-44" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map(card)}</div>
      </div>
      <div className="space-y-3">
        <Skeleton className="h-6 w-36" />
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
    </div>
  );
}
