"use client";

import { memo } from "react";
import {
  ArrowUpRight,
  CircleDot,
  Files,
  GitCommitHorizontal,
  GitPullRequest,
} from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { formatCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { ProjectTab } from "@/features/projects/types/project.types";
import type { WorkSummary } from "./work-items";

export interface MetricStripData {
  commitsInWindow?: number;
  days: number;
  totalFiles?: number | null;
  indexedFiles?: number | null;
  work?: WorkSummary;
}

interface MetricStripProps {
  data: MetricStripData;
  isLoading?: boolean;
  onNavigate?: (tab: ProjectTab) => void;
}

function MetricStrip({ data, isLoading, onNavigate }: MetricStripProps) {
  const tiles = [
    {
      label: "Commits",
      scope: `${data.days}d`,
      value: data.commitsInWindow,
      icon: GitCommitHorizontal,
      target: "commits" as const,
      loading: isLoading,
    },
    {
      label: "Open pull requests",
      scope: "Snapshot",
      value: data.work?.openPullRequests,
      icon: GitPullRequest,
      target: "pull-requests" as const,
      loading: isLoading,
    },
    {
      label: "Open issues",
      scope: "Snapshot",
      value: data.work?.openIssues,
      icon: CircleDot,
      target: "issues" as const,
      loading: isLoading,
    },
    {
      label: "Searchable files",
      scope: "Snapshot",
      value: data.indexedFiles,
      detail:
        data.totalFiles == null
          ? undefined
          : `of ${formatCount(data.totalFiles)} repository ${data.totalFiles === 1 ? "file" : "files"}`,
      icon: Files,
      target: "files" as const,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Project metrics"
      className="project-overview-metrics"
    >
      {tiles.map(
        ({ label, scope, value, detail, icon: Icon, target, loading }) => {
          const unavailable = value == null;
          const amount = unavailable ? "—" : formatCount(value);
          const body = (
            <>
              <span className="flex min-w-0 items-center gap-2">
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    !loading && value != null && value > 0
                      ? "text-[var(--ws-accent-text)]"
                      : "text-[var(--ws-subtle)]",
                  )}
                  aria-hidden="true"
                />
                <span className="text-muted-foreground min-w-0 text-xs font-medium">
                  {label}
                </span>
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                {loading ? (
                  <Skeleton className="h-7 w-12" />
                ) : (
                  <span
                    className={cn(
                      "font-mono text-2xl leading-none font-semibold tracking-tight tabular-nums",
                      (value === 0 || unavailable) && "text-[var(--ws-subtle)]",
                    )}
                  >
                    {amount}
                  </span>
                )}
                <span className="rounded-md bg-[var(--ws-surface-inset)] px-1.5 py-0.5 text-[11px] text-[var(--ws-subtle)]">
                  {scope}
                </span>
                {detail && (
                  <span className="text-muted-foreground text-[11px]">
                    {detail}
                  </span>
                )}
              </span>
              {onNavigate && (
                <ArrowUpRight
                  aria-hidden="true"
                  className="absolute end-3 top-3 size-3.5 text-[var(--ws-accent-text)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              )}
            </>
          );
          const className =
            "project-overview-card project-overview-metric group relative flex min-w-0 flex-col justify-between gap-2 p-3.5 pe-7 text-left";
          return onNavigate ? (
            <button
              key={target}
              type="button"
              onClick={() => onNavigate(target)}
              className={className}
              aria-label={`${label}: ${loading ? "loading" : unavailable ? "unavailable" : amount}. ${scope}.`}
            >
              {body}
            </button>
          ) : (
            <div key={target} className={className}>
              {body}
            </div>
          );
        },
      )}
    </div>
  );
}
export { MetricStrip };
export default memo(MetricStrip);
