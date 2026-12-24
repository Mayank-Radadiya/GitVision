import { Skeleton } from "@/shared/components/ui/skeleton";
export function OverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading project overview"
      aria-busy="true"
      className="overview-body overview-loading"
    >
      <div
        aria-hidden="true"
        className="project-overview-panel overview-ai-loading"
      >
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-8 w-full" />
      </div>
      <div aria-hidden="true" className="project-overview-metrics">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="project-overview-metric">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="project-overview-layout">
        <div className="project-overview-main-col">
          <div className="project-overview-panel space-y-5">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
        <div className="project-overview-panel space-y-5">
          <Skeleton className="h-6 w-28" />
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
