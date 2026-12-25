import { Skeleton } from "@/shared/components/ui/skeleton";

/**
 * Layout-matched loading skeleton for `/dashboard`.
 * Mirrors Header → 4 Stat Cards → 2-column workspace (3/5 | 2/5).
 */
export default function Loading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading dashboard"
      className="mx-auto min-h-(--app-viewport-height) max-w-350 space-y-6 px-5 pt-6 pb-8 md:p-6 lg:p-8"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56 rounded-lg" />
          <Skeleton className="h-4 w-36 rounded" />
        </div>
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-9 flex-1 rounded-lg sm:w-48 sm:flex-none" />
          <Skeleton className="h-9 w-32 shrink-0 rounded-lg" />
        </div>
      </div>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="border-border bg-card flex items-start justify-between gap-3 rounded-2xl border p-4 sm:p-5"
          >
            <div className="min-w-0 flex-1 space-y-2.5">
              <Skeleton className="h-3.5 w-16 rounded" />
              <Skeleton className="h-8 w-14 rounded" />
              <Skeleton className="h-3 w-24 max-w-full rounded" />
            </div>
            <Skeleton className="hidden h-10 w-10 shrink-0 rounded-xl sm:block" />
          </div>
        ))}
      </div>

      {/* 2-column workspace (3/5 | 2/5) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-3.5 lg:col-span-3">
          <Skeleton className="h-5 w-32 rounded" />
          <div className="flex gap-2.5">
            <Skeleton className="h-9 flex-1 rounded-lg" />
            <Skeleton className="h-9 w-36 shrink-0 rounded-lg" />
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              className="border-border bg-card flex items-center gap-3.5 rounded-2xl border px-4 py-3.5"
            >
              <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-40 rounded" />
                <Skeleton className="h-3.5 w-56 max-w-full rounded" />
              </div>
              <div className="hidden gap-3 sm:flex">
                <Skeleton className="h-4 w-16 rounded" />
                <Skeleton className="h-4 w-20 rounded" />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-5 lg:col-span-2">
          <div className="border-border bg-card space-y-3 rounded-2xl border p-5">
            <Skeleton className="h-4 w-28 rounded" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
          <div className="border-border bg-card space-y-3 rounded-2xl border p-5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-2.5 w-full rounded-full" />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-4 w-full rounded" />
              <Skeleton className="h-4 w-full rounded" />
            </div>
          </div>
          <div className="border-border bg-card space-y-3 rounded-2xl border p-5">
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-5 w-48 rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}
