import { Skeleton } from "@/shared/components/ui/skeleton";

export function OverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading project overview"
      className="min-w-0 space-y-6"
    >
      {/* Primary Ask box skeleton */}
      <div className="project-overview-hero space-y-3 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-28" />
        </div>
        <Skeleton className="h-10 w-full rounded-[var(--gv-radius-md)]" />
        <div className="project-overview-prompts">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton
              key={i}
              className="h-9 w-full rounded-[var(--gv-radius-md)]"
            />
          ))}
        </div>
      </div>

      {/* Main 8-col + Side 4-col skeleton */}
      <div className="project-overview-layout">
        <div className="project-overview-main-col min-w-0 space-y-6">
          {/* Repo brief */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Skeleton className="h-5 w-16 rounded-[var(--gv-radius-sm)]" />
              <Skeleton className="h-5 w-20 rounded-[var(--gv-radius-sm)]" />
              <Skeleton className="h-5 w-14 rounded-[var(--gv-radius-sm)]" />
            </div>
          </div>

          {/* Potential risks */}
          <div className="border-border space-y-3 border-t pt-6">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-8 w-36 rounded-[var(--gv-radius-md)]" />
            </div>
            <Skeleton className="h-10 w-full rounded-[var(--gv-radius-md)]" />
          </div>

          {/* Commit activity */}
          <div className="border-border space-y-3 border-t pt-6">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-8 w-28 rounded-[var(--gv-radius-md)]" />
            </div>
            <Skeleton className="h-[204px] w-full rounded-[var(--gv-radius-md)]" />
          </div>
        </div>

        {/* Side panel */}
        <div className="project-overview-side min-w-0 space-y-5">
          <Skeleton className="h-4 w-32" />
          <div className="space-y-2">
            <div className="flex justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-10" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
          <div className="border-border space-y-2.5 border-t pt-4">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
          </div>
          <div className="border-border space-y-2 border-t pt-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-9 w-full rounded-[var(--gv-radius-md)]" />
            <Skeleton className="h-9 w-full rounded-[var(--gv-radius-md)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
export default OverviewSkeleton;
