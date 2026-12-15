import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton of the product list (docs/05 Feedback: skeletons, not spinners). */
export default function ProductsLoading() {
  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[200px_1fr] lg:gap-8 lg:space-y-0" aria-busy="true">
      <span className="sr-only">Loading products</span>
      <div className="flex gap-2 overflow-hidden lg:flex-col lg:gap-1 lg:pt-16">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-full lg:w-full lg:rounded-md" />
        ))}
      </div>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-5 w-24" />
          </div>
          <Skeleton className="h-10 w-48" />
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="space-y-3 rounded-xl bg-white p-3 shadow-sm">
              <Skeleton className="aspect-square w-full rounded-xl" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
