import { OverviewSkeleton } from "./overview/overview-skeleton";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { ListSkeleton } from "./workspace-ui";

export function SectionSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading project section"
      className="space-y-5"
    >
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-9 w-full" />
      <div className="border-border bg-card overflow-hidden rounded-xl border">
        <ListSkeleton />
      </div>
      <span className="sr-only">Loading project section…</span>
    </div>
  );
}
export default function WorkspaceSkeleton() {
  return (
    <div className="project-workspace overview-loading bg-background min-h-(--app-viewport-height)">
      <div className="project-header-surface border-border border-b">
        <div className="mx-auto max-w-[1280px] px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="mb-2 flex h-7 items-center justify-between gap-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-7 w-8 rounded-lg sm:w-32" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex-[1_1_260px] space-y-2">
              <Skeleton className="h-7 w-56 max-w-full" />
              <Skeleton className="h-5 w-80 max-w-full" />
            </div>
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <Skeleton className="h-8 w-28 rounded-lg" />
              <Skeleton className="h-8 w-20 rounded-lg" />
              {[0, 1, 2].map((i) => (
                <Skeleton className="size-8 rounded-lg" key={i} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="border-border border-b">
        <div className="mx-auto flex max-w-[1280px] gap-2 overflow-hidden px-4 py-2.5 sm:px-6 lg:px-8">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-20 shrink-0 rounded-md" />
          ))}
        </div>
      </div>
      <div className="project-content mx-auto max-w-[1280px] px-4 pt-4 pb-12 sm:px-6 lg:px-8">
        <OverviewSkeleton />
      </div>
    </div>
  );
}
