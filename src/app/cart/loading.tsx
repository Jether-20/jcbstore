import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton of the cart (docs/05 Feedback: skeletons, not spinners). */
export default function CartLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only">Loading your cart</span>
      <Skeleton className="h-9 w-40" />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
        <div className="space-y-4">
          {Array.from({ length: 2 }, (_, g) => (
            <div key={g} className="space-y-4 rounded-xl bg-white p-4 shadow-sm md:p-6">
              <Skeleton className="h-6 w-48" />
              {Array.from({ length: 2 }, (_, i) => (
                <div key={i} className="flex gap-3 md:gap-4">
                  <Skeleton className="aspect-square w-16 rounded-xl md:w-20" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <Skeleton className="h-8 w-28" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-xl bg-white p-4 shadow-sm md:p-6">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    </div>
  );
}
