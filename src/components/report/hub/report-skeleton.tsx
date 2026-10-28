import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** The report's shape while an analysis streams in, so the page doesn't jump when it arrives. */
export function ReportSkeleton() {
  return (
    <div className="mt-6 space-y-6" data-testid="report-skeleton" aria-hidden="true">
      <Card className="overflow-hidden">
        <div className="grid lg:grid-cols-[1fr_22rem]">
          <div className="space-y-5 p-6 sm:p-8">
            <div className="flex gap-5">
              <Skeleton className="size-20 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-3">
                <Skeleton className="h-9 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </div>
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <div className="grid grid-cols-4 gap-6 pt-3">
              {[0, 1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-10" />
              ))}
            </div>
          </div>
          <div className="grid place-items-center border-t border-border p-8 lg:border-l lg:border-t-0">
            <Skeleton className="size-40 rounded-full" />
          </div>
        </div>
      </Card>
      <Skeleton className="h-11 rounded-lg" />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}
