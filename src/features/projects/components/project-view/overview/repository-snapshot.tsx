"use client";

import { memo } from "react";
import type { ReactElement } from "react";
import {
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  LayoutDashboard,
  Star,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { formatCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { describeSyncFreshness } from "./repo-vitals";
import { useNow } from "./use-now";

export interface RepositorySnapshotProps {
  star?: number | null;
  forks?: number | null;
  totalCommits?: number | null;
  totalContributors?: number | null;
  totalBranches?: number | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
  totalFiles?: number | null;
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
  isLoading?: boolean;
  onOpenDetails?: () => void;
}

function formatMetric(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? formatCount(value)
    : "—";
}

function RepositorySnapshotComponent({
  star,
  forks,
  totalCommits,
  totalContributors,
  totalBranches,
  indexedFileCount,
  totalFileCount,
  totalFiles,
  syncStatus,
  lastSyncedAt,
  createdAt,
  lastSyncError,
  isLoading = false,
  onOpenDetails,
}: RepositorySnapshotProps): ReactElement {
  const now = useNow();

  const indexed =
    typeof indexedFileCount === "number" && Number.isFinite(indexedFileCount)
      ? indexedFileCount
      : null;
  const totalCandidate = totalFileCount ?? totalFiles;
  const total =
    typeof totalCandidate === "number" && Number.isFinite(totalCandidate)
      ? totalCandidate
      : null;
  const filesValue =
    indexed !== null && total !== null
      ? `${formatCount(indexed)} / ${formatCount(total)}`
      : "—";

  const metrics: Array<{ key: string; label: string; value: string; icon: LucideIcon }> = [
    { key: "stars", label: "Stars", value: formatMetric(star), icon: Star },
    { key: "forks", label: "Forks", value: formatMetric(forks), icon: GitFork },
    {
      key: "commits",
      label: "Commits",
      value: formatMetric(totalCommits),
      icon: GitCommitHorizontal,
    },
    {
      key: "contributors",
      label: "Contributors",
      value: formatMetric(totalContributors),
      icon: Users,
    },
    {
      key: "branches",
      label: "Branches",
      value: formatMetric(totalBranches),
      icon: GitBranch,
    },
    { key: "files", label: "Indexed files", value: filesValue, icon: FileCode2 },
  ];

  const freshness = now
    ? describeSyncFreshness(lastSyncedAt, now, {
        syncStatus,
        createdAt,
        lastSyncError,
      })
    : null;
  const statusLabel =
    freshness?.label ?? (lastSyncedAt ? "Sync time unavailable" : "Not synced yet");
  const statusClassName = freshness?.className ?? "text-muted-foreground";

  return (
    <section
      aria-labelledby="repository-snapshot-heading"
      className="project-overview-snapshot min-w-0"
    >
      <header className="project-overview-snapshot-head flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="project-overview-panel-icon"
            aria-hidden="true"
          >
            <LayoutDashboard className="size-4" />
          </span>
          <h2
            id="repository-snapshot-heading"
            className="text-foreground text-base font-semibold tracking-tight"
          >
            Repository snapshot
          </h2>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span
            className={cn(
              "project-overview-status-pill inline-flex items-center gap-1.5 font-medium",
              statusClassName,
            )}
          >
            <span
              className="size-1.5 rounded-full bg-current"
              aria-hidden="true"
            />
            {statusLabel}
          </span>
          {onOpenDetails && (
            <button
              type="button"
              onClick={onOpenDetails}
              className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-8 items-center rounded-[var(--gv-radius-sm)] border px-2.5 text-xs font-medium transition-colors duration-[var(--ws-dur-fast)] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              View details
            </button>
          )}
        </div>
      </header>

      {isLoading ? (
        <div className="project-overview-snapshot-grid" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="project-overview-snapshot-cell project-overview-snapshot-skeleton"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-16 rounded-[var(--gv-radius-sm)]" />
                <Skeleton className="size-7 rounded-[var(--gv-radius-md)]" />
              </div>
              <Skeleton className="h-8 w-20 rounded-[var(--gv-radius-sm)]" />
            </div>
          ))}
        </div>
      ) : (
        <dl className="project-overview-snapshot-grid">
          {metrics.map(({ key, label, value, icon: Icon }) => (
            <div key={key} className="project-overview-snapshot-cell">
              <dt className="text-muted-foreground flex items-center justify-between gap-2 text-xs font-medium">
                <span>{label}</span>
                <span
                  className="project-overview-stat-icon inline-flex shrink-0 items-center justify-center"
                  aria-hidden="true"
                >
                  <Icon className="size-3.5" />
                </span>
              </dt>
              <dd className="text-foreground mt-3 truncate text-2xl leading-none font-semibold tracking-tight tabular-nums sm:text-[1.75rem]">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export const RepositorySnapshot = memo(RepositorySnapshotComponent);
export default RepositorySnapshot;
