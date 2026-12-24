import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

export function OverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading project overview"
      className="min-w-0 space-y-4"
    >
      <div className={cn("project-overview-hero", "p-4 sm:p-5")}>
        <div className="project-overview-hero-heading">
          <div className="flex items-start gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="min-w-0 space-y-1.5">
              <Skeleton className="h-6 w-40 max-w-full" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
          </div>
          <div className={cn("project-overview-index", "space-y-2")}>
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-4 w-32 max-w-full" />
            <Skeleton className="h-1.5 w-full rounded-full" />
          </div>
          <div className="project-overview-quick-actions">
            <div className="project-overview-prompts">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded-lg" />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="project-overview-metrics">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className={cn(
              "project-overview-card project-overview-metric",
              "flex flex-col justify-between p-3.5",
            )}
          >
            <Skeleton className="h-4 w-28 max-w-full" />
            <Skeleton className="h-7 w-20 max-w-full" />
          </div>
        ))}
      </div>

      <div className="project-overview-main">
        <div className={cn("project-overview-card", "min-w-0 p-4 sm:p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-8 w-32 rounded-lg" />
          </div>
          <Skeleton className="mt-4 h-24 w-full rounded-lg" />
        </div>
        <div className={cn("project-overview-card", "space-y-3 p-4 sm:p-5")}>
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-14 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
export default OverviewSkeleton;
