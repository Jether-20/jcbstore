import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton of the admin products list (US-34; docs/05 Feedback: skeletons, not spinners). */
export default function AdminProductsLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only">Loading products</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="flex max-w-md gap-2">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 w-24" />
      </div>
      <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="hidden h-5 w-32 md:block" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
