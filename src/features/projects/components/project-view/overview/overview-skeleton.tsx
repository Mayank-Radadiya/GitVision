import { Skeleton } from "@/shared/components/ui/skeleton";

export function OverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading project overview"
      className="min-w-0 space-y-5"
    >
      {/* Repository snapshot stat tiles */}
      <div className="project-overview-snapshot" aria-hidden="true">
        <div className="project-overview-snapshot-head flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
            <Skeleton className="h-5 w-36 rounded-[var(--gv-radius-sm)]" />
          </div>
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
        <div className="project-overview-snapshot-grid">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="project-overview-snapshot-cell project-overview-snapshot-skeleton"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-16 rounded-[var(--gv-radius-sm)]" />
                <Skeleton className="size-7 rounded-[var(--gv-radius-md)]" />
              </div>
              <Skeleton className="h-8 w-20 rounded-[var(--gv-radius-sm)]" />
            </div>
          ))}
        </div>
      </div>

      {/* Ask command center */}
      <div
        className="project-overview-hero project-overview-ai space-y-4 p-4 sm:p-5"
        aria-hidden="true"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-[34px] rounded-[var(--gv-radius-md)]" />
            <Skeleton className="h-5 w-44" />
          </div>
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
        <Skeleton className="h-11 w-full rounded-[var(--gv-radius-md)]" />
        <div className="project-overview-prompts">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton
              key={i}
              className="h-9 w-full rounded-[var(--gv-radius-md)]"
            />
          ))}
        </div>
      </div>

      {/* Bento main + sticky status skeleton */}
      <div className="project-overview-layout">
        <div className="project-overview-main-col min-w-0">
          <div className="project-overview-bento" aria-hidden="true">
            <div className="project-overview-bento-brief project-overview-panel space-y-3">
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
                <Skeleton className="h-5 w-36" />
              </div>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Skeleton className="h-5 w-16 rounded-[var(--gv-radius-sm)]" />
                <Skeleton className="h-5 w-20 rounded-[var(--gv-radius-sm)]" />
                <Skeleton className="h-5 w-14 rounded-[var(--gv-radius-sm)]" />
              </div>
            </div>
            <div className="project-overview-bento-risk project-overview-panel space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
                  <Skeleton className="h-5 w-32" />
                </div>
                <Skeleton className="h-8 w-32 rounded-[var(--gv-radius-md)]" />
              </div>
              <Skeleton className="h-10 w-full rounded-[var(--gv-radius-md)]" />
            </div>
          </div>

          <div className="project-overview-panel space-y-3" aria-hidden="true">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
                <div className="space-y-1.5">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton className="h-8 w-28 rounded-[var(--gv-radius-md)]" />
            </div>
            <Skeleton className="h-[204px] w-full rounded-[var(--gv-radius-md)]" />
          </div>

          <div className="project-overview-bento" aria-hidden="true">
            <div className="project-overview-bento-commits project-overview-panel space-y-3">
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
                <Skeleton className="h-5 w-36" />
              </div>
              {Array.from({ length: 3 }, (_, index) => (
                <div key={index} className="flex items-center gap-2.5">
                  <Skeleton className="size-6 rounded-full" />
                  <Skeleton className="h-3 flex-1" />
                  <Skeleton className="h-3 w-12" />
                </div>
              ))}
            </div>
            <div className="project-overview-bento-meta">
              <div className="project-overview-panel space-y-3">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
                  <Skeleton className="h-5 w-32" />
                </div>
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
              </div>
              <div className="project-overview-panel space-y-3">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
                  <Skeleton className="h-5 w-24" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          </div>
        </div>

        <div
          className="project-overview-side project-overview-panel space-y-4"
          aria-hidden="true"
        >
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-[30px] rounded-[var(--gv-radius-md)]" />
            <Skeleton className="h-5 w-36" />
          </div>
          <div className="project-overview-coverage space-y-2.5">
            <div className="flex justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-4 w-10" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-3 w-3/4" />
          </div>
          <div className="project-overview-facts space-y-2.5">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
          </div>
          <div className="space-y-2.5">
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
