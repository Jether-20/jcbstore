import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton of the admin dashboard (US-36; docs/05 Feedback: skeletons, not spinners): three groups
 * of stat cards. In a route group so the other admin pages keep their own loading.
 */
export default function AdminDashboardLoading() {
  const card = (i: number) => <Skeleton key={i} className="h-24 rounded-xl" />;
  return (
    <div className="space-y-8" aria-busy="true">
      <span className="sr-only">Loading dashboard</span>
      <Skeleton className="h-8 w-40" />
      {[3, 2, 2].map((cards, group) => (
        <div key={group} className="space-y-3">
          <Skeleton className="h-6 w-28" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: cards }, (_, i) => card(i))}
          </div>
        </div>
      ))}
    </div>
  );
}
