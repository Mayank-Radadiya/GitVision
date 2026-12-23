import { Skeleton } from "@/src/shared/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="bg-background min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_384px] dark:bg-[#0f0f12]">
      {/* Center composer-first skeleton */}
      <div className="flex flex-col justify-center px-4 pt-16 pb-10 sm:px-8 md:pt-10 lg:px-12">
        <div className="mx-auto w-full max-w-2xl space-y-6">
          <div className="space-y-2 text-center">
            <Skeleton className="mx-auto h-9 w-64 rounded-lg" />
            <Skeleton className="mx-auto h-4 w-80 max-w-full rounded-md" />
          </div>

          {/* Mode pill + repo selector row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Skeleton className="h-9 w-44 rounded-xl" />
            <Skeleton className="h-9 w-56 rounded-xl" />
          </div>

          {/* Composer skeleton */}
          <div className="border-border/70 bg-card space-y-3 rounded-2xl border p-4 dark:border-white/[0.07] dark:bg-[#15151a]">
            <Skeleton className="h-16 w-full rounded-lg" />
            <div className="flex items-center justify-between border-t border-white/[0.05] pt-2.5">
              <Skeleton className="h-4 w-36 rounded" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-8 w-28 rounded-lg" />
                <Skeleton className="h-8 w-8 rounded-xl" />
              </div>
            </div>
          </div>

          {/* Starter chips skeleton */}
          <div className="flex flex-wrap justify-center gap-2">
            <Skeleton className="h-8 w-44 rounded-full" />
            <Skeleton className="h-8 w-40 rounded-full" />
            <Skeleton className="h-8 w-36 rounded-full" />
          </div>

          {/* Inline capability strip */}
          <Skeleton className="mx-auto h-4 w-72 rounded" />
        </div>
      </div>

      {/* Right sticky History rail skeleton */}
      <div className="border-border/70 bg-card/50 flex flex-col gap-3 border-t p-4 lg:border-t-0 lg:border-l lg:p-4 dark:border-white/[0.07] dark:bg-[#15151a]/80">
        <div className="flex items-center justify-between">
          <Skeleton className="h-5 w-20 rounded" />
          <Skeleton className="h-7 w-14 rounded-md" />
        </div>
        <Skeleton className="h-9 w-full rounded-lg" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-7 w-11 rounded-lg" />
          <Skeleton className="h-7 w-20 rounded-lg" />
          <Skeleton className="h-7 w-16 rounded-lg" />
          <Skeleton className="ml-auto h-7 w-24 rounded-lg" />
        </div>
        <div className="space-y-2 pt-2">
          <Skeleton className="h-3 w-12 rounded" />
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
