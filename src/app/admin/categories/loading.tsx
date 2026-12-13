import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Skeleton matching the categories page (docs/05 Feedback: skeletons, not spinners).
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading categories">
      <Skeleton className="h-8 w-40" />
      <Card>
        <CardContent className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
      <Card className="space-y-3 p-4">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </Card>
    </div>
  );
}
