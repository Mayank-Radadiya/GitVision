"use client";

/**
 * Search bar with sort for the project list.
 */

import { memo } from "react";
import { ArrowUpDown, ChevronDown, Search } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { SORT_OPTIONS } from "@/features/dashboard/constants/dashboard.constants";
import type { ProjectSortKey } from "@/features/dashboard/types/dashboard.types";

interface ProjectSearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  sortKey: ProjectSortKey;
  onSortChange: (key: ProjectSortKey) => void;
  resultCount: number;
  totalCount?: number;
}

function ProjectSearchBar({
  query,
  onQueryChange,
  sortKey,
  onSortChange,
  resultCount,
  totalCount,
}: ProjectSearchBarProps) {
  const displayTotal = totalCount ?? resultCount;
  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sortKey)?.label ?? "Most Recent";

  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      {/* Search Input */}
      <div className="relative w-full flex-1 sm:max-w-sm">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="text"
          placeholder={`Search ${displayTotal} project${displayTotal === 1 ? "" : "s"}…`}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          className={cn(
            "border-border bg-card text-foreground placeholder:text-muted-foreground w-full rounded-xl border py-2 pr-3 pl-9 text-sm transition-colors duration-150",
            "focus-visible:border-blue-500/50 focus-visible:ring-blue-500/20 focus-visible:ring-2 focus-visible:outline-none",
          )}
          aria-label="Search projects"
        />
      </div>

      {/* Sort */}
      <div className="relative w-full shrink-0 sm:w-auto">
        <ArrowUpDown
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
          aria-hidden="true"
        />
        <select
          value={sortKey}
          onChange={(e) => onSortChange(e.target.value as ProjectSortKey)}
          title={activeSortLabel}
          className={cn(
            "border-border bg-card text-foreground hover:border-blue-500/35 w-full min-w-38 cursor-pointer appearance-none overflow-hidden rounded-xl border py-2 pr-8 pl-8 text-xs font-medium text-ellipsis transition-colors duration-150 sm:w-auto",
            "focus-visible:border-blue-500/50 focus-visible:ring-blue-500/20 focus-visible:ring-2 focus-visible:outline-none",
          )}
          aria-label="Sort projects"
        >
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

export default memo(ProjectSearchBar);
