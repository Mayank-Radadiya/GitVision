/**
 * Skeleton loading state for the project list.
 */

import { memo } from "react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { SKELETON_COUNT } from "@/features/dashboard/constants/dashboard.constants";

function ProjectListSkeleton() {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: SKELETON_COUNT }, (_, i) => (
        <div
          key={i}
          className="border-border bg-card flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4"
        >
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-40 rounded" />
            <Skeleton className="h-3 w-52 max-w-full rounded" />
          </div>
          <div className="hidden items-center gap-3 sm:flex">
            <Skeleton className="h-3.5 w-16 rounded" />
            <Skeleton className="h-3.5 w-14 rounded" />
            <Skeleton className="h-3.5 w-18 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default memo(ProjectListSkeleton);
