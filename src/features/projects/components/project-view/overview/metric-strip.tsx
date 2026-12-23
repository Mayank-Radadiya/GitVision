"use client";

import { memo } from "react";
import {
  ArrowUpRight,
  Files,
  GitCommitHorizontal,
  GitPullRequest,
  CircleDot,
} from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { formatCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { ProjectTab } from "@/features/projects/types/project.types";
import type { WorkSummary } from "./work-items";
import { describeTrend } from "./activity-panel";

export interface MetricStripData {
  totalCommits?: number | null;
  commitsInWindow?: number | null;
  priorWindowCommits?: number | null;
  days?: number;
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
  const days = data.days ?? 30;
  const trend =
    data.commitsInWindow != null && data.priorWindowCommits != null
      ? describeTrend({
          commitsInWindow: data.commitsInWindow,
          priorWindowCommits: data.priorWindowCommits,
          activeDays: 0,
        }).label
      : "Period comparison unavailable";
  const tiles = [
    {
      label: "Commits",
      scope: `${days}d`,
      value: data.commitsInWindow,
      detail: trend,
      icon: GitCommitHorizontal,
      target: "commits" as const,
      loading: isLoading,
      semantic: "accent" as const,
    },
    {
      label: "Open pull requests",
      scope: "All time",
      value: data.work?.openPullRequests,
      detail: data.work
        ? `${formatCount(data.work.mergedPullRequests)} closed`
        : "Work data unavailable",
      icon: GitPullRequest,
      target: "pull-requests" as const,
      loading: isLoading,
      semantic: "accent" as const,
    },
    {
      label: "Open issues",
      scope: "All time",
      value: data.work?.openIssues,
      detail: data.work
        ? `${formatCount(data.work.closedIssues)} closed`
        : "Work data unavailable",
      icon: CircleDot,
      target: "issues" as const,
      loading: isLoading,
      semantic: "accent" as const,
    },
    {
      label: "Searchable files",
      scope: "Snapshot",
      value: data.indexedFiles,
      detail:
        data.totalFiles == null
          ? "Coverage unavailable"
          : `of ${formatCount(data.totalFiles)} repository ${data.totalFiles === 1 ? "file" : "files"}`,
      icon: Files,
      target: "files" as const,
      loading: false,
      semantic: "ready" as const,
    },
  ];

  return (
    <div
      aria-label="Project metrics"
      className="overview-panel project-metrics-bar min-w-0 overflow-hidden"
    >
      {tiles.map(
        ({
          label,
          scope,
          value,
          detail,
          icon: Icon,
          target,
          loading,
          semantic,
        }) => {
          const isZero = value === 0;
          const isUnavailable = value == null;
          const isActive = !loading && !isZero && !isUnavailable;
          const body = (
            <>
              <span className="flex items-center justify-between gap-1.5 text-xs font-medium">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0 transition-colors",
                      isActive && semantic === "ready"
                        ? "text-gv-moss"
                        : isActive
                          ? "text-[var(--ws-accent-text)]"
                          : "text-[var(--ws-subtle)]",
                    )}
                    aria-hidden="true"
                  />
                  <span className="text-muted-foreground truncate">{label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="text-[var(--ws-subtle)] bg-[var(--ws-surface-inset)] rounded px-1.5 py-px font-mono text-[10px] leading-4 font-normal tabular-nums">
                    {scope}
                  </span>
                  <ArrowUpRight
                    className="text-[var(--ws-accent-text)] hidden size-3 shrink-0 opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 group-focus-visible:opacity-100 lg:inline"
                    aria-hidden="true"
                  />
                </span>
              </span>
              {loading ? (
                <>
                  <Skeleton className="mt-2.5 h-6 w-12" />
                  <Skeleton className="mt-1.5 h-3 w-2/3" />
                </>
              ) : (
                <>
                  <span
                    className={cn(
                      "mt-2.5 block font-mono text-2xl leading-none font-semibold tracking-tight tabular-nums",
                      isZero || isUnavailable
                        ? "text-[var(--ws-subtle)]"
                        : "text-foreground",
                    )}
                  >
                    {isUnavailable ? "—" : formatCount(value)}
                  </span>
                  <span className="text-muted-foreground mt-1.5 block truncate text-[11px] leading-snug">
                    {detail}
                  </span>
                </>
              )}
            </>
          );
          const classes =
            "project-metrics-cell group flex min-h-[92px] min-w-0 flex-col justify-between px-4 py-3.5 text-left transition-colors duration-150";
          return onNavigate ? (
            <button
              key={label}
              type="button"
              onClick={() => onNavigate(target)}
              className={cn(
                classes,
                "hover:bg-[var(--ws-surface-inset)]/70 focus-visible:bg-[var(--ws-surface-inset)]/70 active:bg-[var(--ws-surface-inset)]",
              )}
              aria-label={`${label}: ${isUnavailable ? "unavailable" : formatCount(value)}. View ${target}.`}
            >
              {body}
            </button>
          ) : (
            <div key={label} className={classes}>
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
