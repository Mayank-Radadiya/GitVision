import { Skeleton } from "@/shared/components/ui/skeleton";
import { ListSkeleton } from "../workspace-ui";

export function OverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading project overview"
      className="space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="hidden h-3 w-48 sm:block" />
        </div>
        <Skeleton className="h-8 w-36 shrink-0 rounded-lg" />
      </div>

      <div className="overview-ai-hub p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-9 w-16 rounded-lg" />
        </div>
        <Skeleton className="mt-3.5 h-2 w-full rounded-full" />
        <div className="mt-3.5 flex flex-wrap gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-40 rounded-lg" />
          ))}
        </div>
      </div>

      <div className="overview-panel project-metrics-bar overflow-hidden">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="project-metrics-cell min-h-[92px] px-4 py-3.5"
          >
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-2.5 h-6 w-12" />
            <Skeleton className="mt-1.5 h-3 w-2/3" />
          </div>
        ))}
      </div>

      <div className="overview-row">
        <div className="overview-panel p-5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-2 h-7 w-28" />
          <Skeleton className="mt-4 h-[148px] w-full rounded-lg" />
          <Skeleton className="mt-4 h-10 w-full" />
        </div>
        <div className="overview-panel p-5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-1.5 h-3 w-28" />
          <Skeleton className="mt-4 h-24 w-full rounded-lg" />
          <Skeleton className="mt-4 h-16 w-full rounded-lg" />
        </div>
      </div>

      <div className="overview-secondary">
        <div className="overview-panel p-5">
          <Skeleton className="mb-4 h-4 w-28" />
          <ListSkeleton rows={3} />
        </div>
        <div className="overview-panel p-5">
          <Skeleton className="mb-4 h-4 w-28" />
          <ListSkeleton rows={3} />
        </div>
      </div>

      <span className="sr-only">Loading project overview…</span>
    </div>
  );
}
export default OverviewSkeleton;
