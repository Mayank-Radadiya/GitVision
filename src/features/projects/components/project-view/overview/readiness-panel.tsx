"use client";

import { memo } from "react";
import {
  Clock3,
  GitBranch,
  GitFork,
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
}: ReadinessPanelProps) {
  const now = useNow();

  const snapshot = [
    { label: "Branches", value: totalBranches, Icon: GitBranch },
    { label: "Contributors", value: totalContributors, Icon: Users },
    { label: "Stars", value: star, Icon: Star },
    { label: "Forks", value: forks, Icon: GitFork },
  ].filter(({ value }) => value != null && value > 0);

  return (
    <section
      aria-labelledby="readiness-panel-heading"
      className={cn("project-overview-card", "min-w-0 space-y-3 p-4 sm:p-5")}
    >
      <header className="flex items-start justify-between gap-2">
        <h2
          id="readiness-panel-heading"
          className="text-foreground text-base font-semibold tracking-tight"
        >
          Repository readiness &amp; backlog
        </h2>
        {onOpenDetails && (
          <button
            type="button"
            aria-label="Open repository details"
            title="Open repository details"
            onClick={onOpenDetails}
            className="text-muted-foreground hover:text-foreground -mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-[var(--ws-surface-inset)]"
          >
            <PanelRight className="size-4" aria-hidden="true" />
          </button>
        )}
      </header>

      <WorkItems
        work={work}
        isLoading={isWorkLoading}
        hasFailed={workFailed}
        onOpenIssues={onNavigate ? () => onNavigate("issues") : undefined}
        onOpenPullRequests={
          onNavigate ? () => onNavigate("pull-requests") : undefined
        }
      />

      {(snapshot.length > 0 || lastActivityAt || firstCommitAt) && (
        <div className="space-y-2 rounded-lg bg-[var(--ws-surface-inset)] p-3">
          {snapshot.length > 0 && (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 min-[360px]:grid-cols-2">
              {snapshot.map(({ label, value, Icon }) => (
                <div
                  key={label}
                  className="flex min-w-0 items-center justify-between gap-1.5"
                >
                  <dt className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">{label}</span>
                  </dt>
                  <dd className="font-mono text-xs tabular-nums">
                    {formatCount(value ?? 0)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {(lastActivityAt || firstCommitAt) && (
            <div
              className={cn(
                "text-muted-foreground flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs",
                snapshot.length > 0 && "border-border border-t pt-2",
              )}
            >
              {lastActivityAt && (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Last commit</span>
                  <span className="text-foreground tabular-nums">
                    {now
                      ? formatRelativeShort(lastActivityAt, now)
                      : formatDate(lastActivityAt)}
                  </span>
                </span>
              )}
              {firstCommitAt && <span>Since {formatDate(firstCommitAt)}</span>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export { ReadinessPanel };
export default memo(ReadinessPanel);
