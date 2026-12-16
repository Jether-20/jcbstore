import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton of the checkout page (docs/05 Feedback: skeletons, not spinners). */
export default function CheckoutLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only">Loading checkout</span>
      <Skeleton className="h-9 w-40" />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
        <div className="space-y-6 rounded-xl bg-white p-4 shadow-sm md:p-6">
          <Skeleton className="h-6 w-40" />
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-xl bg-white p-4 shadow-sm md:p-6">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}
