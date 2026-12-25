import { Skeleton } from "@/shared/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading repositories"
      className="code-view-surface min-h-(--app-viewport-height) antialiased"
    >
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        {/* Header skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-6 w-full max-w-36" />
              <Skeleton className="h-4 w-full max-w-56" />
            </div>
          </div>
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>

        {/* Toolbar skeleton */}
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 min-w-[200px] flex-1 rounded-lg" />
          <Skeleton className="h-9 w-56 rounded-lg" />
          <Skeleton className="h-9 w-[130px] rounded-lg" />
        </div>

        {/* List skeleton */}
        <div className="border-border bg-card divide-border/70 divide-y overflow-hidden rounded-xl border">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3.5 px-4 py-3.5">
              <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-full max-w-44" />
                <Skeleton className="h-3 w-full max-w-72" />
              </div>
              <Skeleton className="hidden h-4 w-24 sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
