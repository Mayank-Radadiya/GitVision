import { Skeleton } from "@/src/shared/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="bg-background min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex flex-col justify-center px-4 pt-16 pb-10 sm:px-8 md:pt-10 lg:px-12">
        <div className="mx-auto w-full max-w-2xl space-y-8">
          <div className="space-y-3">
            <Skeleton className="h-6 w-44 rounded-full" />
            <Skeleton className="h-10 w-72" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="border-border bg-card space-y-4 rounded-2xl border p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-56" />
              </div>
            </div>
            <Skeleton className="h-11 w-full rounded-xl" />
            <div className="flex gap-2.5">
              <Skeleton className="h-11 flex-1 rounded-md" />
              <Skeleton className="h-11 flex-1 rounded-md" />
            </div>
          </div>
        </div>
      </div>

      <div className="border-border bg-card/50 space-y-3 border-t p-4 lg:border-t-0 lg:border-l lg:p-5">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-9 w-full rounded-md" />
        <div className="flex gap-1.5">
          <Skeleton className="h-7 w-12 rounded-md" />
          <Skeleton className="h-7 w-20 rounded-md" />
          <Skeleton className="h-7 w-16 rounded-md" />
        </div>
        <div className="space-y-2 pt-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
