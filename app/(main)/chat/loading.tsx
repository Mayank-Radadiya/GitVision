import { Skeleton } from "@/src/shared/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading chat"
      className="bg-background flex h-[var(--app-viewport-height,100dvh)] overflow-hidden dark:bg-[#0f0f12]"
    >
      <div className="border-border hidden w-72 shrink-0 flex-col gap-4 border-r bg-[#f5f7fb] p-4 xl:flex dark:border-white/[0.07] dark:bg-[#15151a]">
        <Skeleton className="h-8 w-36 rounded-lg" />
        <Skeleton className="h-9 w-full rounded-lg" />
        <Skeleton className="h-8 w-full rounded-lg" />
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-4 pt-20 pb-12 sm:px-8 lg:px-10 lg:pb-20">
        <div className="m-auto w-full max-w-[44rem] space-y-6">
          <div className="flex flex-col items-center gap-3">
            <Skeleton className="h-14 w-16 rounded-full" />
            <Skeleton className="h-11 w-2/3 rounded-lg" />
            <Skeleton className="h-5 w-80 max-w-full rounded-md" />
          </div>
          <div className="border-border bg-card flex items-end gap-2 rounded-[22px] border p-3 pt-24 dark:bg-[#191920]">
            <Skeleton className="h-10 w-2/5 rounded-xl" />
            <Skeleton className="ml-auto size-10 rounded-full" />
          </div>
          <div className="space-y-7 pl-10">
            {[65, 80, 58, 72].map((width) => (
              <Skeleton
                key={width}
                className="h-5"
                style={{ width: width + "%" }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
