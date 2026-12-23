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
    <div className="project-workspace bg-background min-h-screen">
      <div className="project-header-surface border-border border-b">
        <div className="mx-auto max-w-[1280px] px-4 pt-3 pb-3.5 sm:px-6 lg:px-8">
          <div className="mb-2.5 flex h-8 items-center justify-between gap-3 pl-12 md:pl-0">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-8 w-44 rounded-lg" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-xl" />
              <div className="space-y-2">
                <Skeleton className="h-6 w-44" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-28 rounded-lg" />
              <Skeleton className="h-9 w-24 rounded-lg" />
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
