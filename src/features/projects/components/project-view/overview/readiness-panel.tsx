"use client";

import { memo } from "react";
import {
  Clock3,
  GitBranch,
  GitFork,
  History,
  PanelRight,
  Star,
  Users,
} from "lucide-react";
import {
  formatCount,
  formatDate,
  formatRelativeShort,
} from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { WorkItems, type WorkSummary } from "./work-items";
import { useNow } from "./use-now";

interface ReadinessPanelProps {
  work?: WorkSummary;
  isWorkLoading?: boolean;
  workFailed?: boolean;
  onNavigate?: (tab: ProjectTab) => void;
  onOpenDetails?: () => void;
  star?: number | null;
  forks?: number | null;
  totalBranches?: number | null;
  totalContributors?: number | null;
  firstCommitAt?: Date | string | null;
  lastActivityAt?: Date | string | null;
  spanDays?: number | null;
}

function ReadinessPanel({
  work,
  isWorkLoading,
  workFailed,
  onNavigate,
  onOpenDetails,
  star,
  forks,
  totalBranches,
  totalContributors,
  firstCommitAt,
  lastActivityAt,
  spanDays,
}: ReadinessPanelProps) {
  const now = useNow();

  const snapshotRows = [
    star != null
      ? { key: "stars", label: "Stars", value: formatCount(star), Icon: Star }
      : null,
    forks != null
      ? {
          key: "forks",
          label: "Forks",
          value: formatCount(forks),
          Icon: GitFork,
        }
      : null,
    totalBranches != null
      ? {
          key: "branches",
          label: "Branches",
          value: formatCount(totalBranches),
          Icon: GitBranch,
        }
      : null,
    totalContributors != null
      ? {
          key: "contributors",
          label: "Contributors",
          value: formatCount(totalContributors),
          Icon: Users,
        }
      : null,
    spanDays != null && spanDays > 0
      ? {
          key: "span",
          label: "History",
          value: `${formatCount(spanDays)}d`,
          Icon: History,
        }
      : null,
  ].filter((row): row is NonNullable<typeof row> => row !== null);

  return (
    <section
      aria-labelledby="readiness-panel-heading"
      className="overview-panel flex h-full min-w-0 flex-col justify-between gap-5 p-5"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3
              id="readiness-panel-heading"
              className="text-foreground text-sm font-semibold tracking-tight"
            >
              Snapshot &amp; backlog
            </h3>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Repository totals · all time
            </p>
          </div>
          {onOpenDetails && (
            <button
              type="button"
              onClick={onOpenDetails}
              className="text-muted-foreground hover:bg-[var(--ws-surface-inset)] hover:text-foreground inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
              aria-label="Open repository details"
            >
              <PanelRight className="size-3" aria-hidden="true" />
              Details
            </button>
          )}
        </div>

        {snapshotRows.length > 0 && (
          <dl className="border-border bg-[var(--ws-surface-inset)]/45 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg border px-3.5 py-3">
            {snapshotRows.map(({ key, label, value, Icon }) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <dt className="text-muted-foreground flex min-w-0 items-center gap-1.5">
                  <Icon
                    className="text-[var(--ws-subtle)] size-3 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </dt>
                <dd
                  className={cn(
                    "shrink-0 font-mono font-medium tabular-nums",
                    value === "0"
                      ? "text-[var(--ws-subtle)]"
                      : "text-foreground",
                  )}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="space-y-2.5">
          <p className="text-[var(--ws-subtle)] text-[11px] font-medium tracking-wider uppercase">
            Open work
          </p>
          <WorkItems
            work={work}
            isLoading={isWorkLoading}
            hasFailed={workFailed}
            compact
            onOpenIssues={onNavigate ? () => onNavigate("issues") : undefined}
            onOpenPullRequests={
              onNavigate ? () => onNavigate("pull-requests") : undefined
            }
          />
        </div>
      </div>

      <div className="border-border text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px]">
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="text-[var(--ws-subtle)] size-3 shrink-0" aria-hidden="true" />
          {lastActivityAt ? (
            <span
              className="tabular-nums"
              title={new Date(lastActivityAt).toLocaleString()}
            >
              Last commit{" "}
              <span className="text-foreground font-mono font-medium">
                {now
                  ? formatRelativeShort(lastActivityAt, now)
                  : formatDate(lastActivityAt)}
              </span>
            </span>
          ) : (
            "No commits synced yet"
          )}
        </span>
        {firstCommitAt && (
          <span className="font-mono text-[10px] tabular-nums">
            Since {formatDate(firstCommitAt)}
          </span>
        )}
      </div>
    </section>
  );
}

export { ReadinessPanel };
export default memo(ReadinessPanel);
