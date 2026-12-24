"use client";

import { memo } from "react";
import {
  ChevronDown,
  Clock3,
  Gauge,
  GitBranch,
  GitFork,
  PanelRight,
  Star,
  Users,
} from "lucide-react";
import { isIndexingInFlight } from "@/src/lib/indexing-status";
import { resolveProjectSyncStatus } from "@/src/lib/project-status";
import {
  formatCount,
  formatDate,
  formatRelativeShort,
  formatTokens,
} from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { CoverageMeter } from "../charts/coverage-meter";
import { describeIndexEconomy, describeIndexHealth } from "./index-health";
import { WorkItems, type WorkSummary } from "./work-items";
import { useNow } from "./use-now";

interface ReadinessPanelProps {
  work?: WorkSummary;
  isWorkLoading?: boolean;
  workFailed?: boolean;
  onNavigate?: (tab: ProjectTab) => void;
  onOpenDetails?: () => void;
  embeddingStatus?: string | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
  totalFiles?: number | null;
  embeddingProgress?: number | null;
  embeddingError?: string | null;
  chunks?: number | null;
  tokens?: number | null;
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
  star?: number | null;
  forks?: number | null;
  totalBranches?: number | null;
  totalContributors?: number | null;
  firstCommitAt?: Date | string | null;
  lastActivityAt?: Date | string | null;
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function ReadinessPanel({
  work,
  isWorkLoading,
  workFailed,
  onNavigate,
  onOpenDetails,
  embeddingStatus,
  indexedFileCount,
  totalFileCount,
  totalFiles,
  embeddingProgress,
  embeddingError,
  chunks,
  tokens,
  syncStatus,
  lastSyncedAt,
  createdAt,
  lastSyncError,
  star,
  forks,
  totalBranches,
  totalContributors,
  firstCommitAt,
  lastActivityAt,
}: ReadinessPanelProps) {
  const now = useNow();

  const embedded = Math.max(0, indexedFileCount ?? 0);
  const isTerminalIndexed =
    embeddingStatus === "completed" || embeddingStatus === "partial";
  const skipped = isTerminalIndexed
    ? Math.max((totalFileCount ?? 0) - embedded, 0)
    : 0;
  const repoTotal = Math.max(totalFiles ?? 0, totalFileCount ?? 0, embedded);
  const unconsidered = isTerminalIndexed
    ? Math.max(repoTotal - Math.max(totalFileCount ?? 0, embedded), 0)
    : Math.max(repoTotal - embedded, 0);
  const total = embedded + skipped + unconsidered;
  const coverage = total > 0 ? (embedded / total) * 100 : null;
  const inFlight = isIndexingInFlight(embeddingStatus ?? "");
  const health = describeIndexHealth(embeddingStatus, {
    embedded,
    skipped,
    unconsidered,
  });
  const economy = describeIndexEconomy({
    chunks,
    tokens,
    indexedFiles: embedded,
  });
  const showLegend = skipped > 0 || unconsidered > 0;
  const hasConsideredSubset =
    isTerminalIndexed &&
    (totalFileCount ?? 0) > 0 &&
    (totalFiles ?? 0) > (totalFileCount ?? 0);

  const syncInfo = now
    ? resolveProjectSyncStatus({
        syncStatus,
        lastSyncedAt,
        createdAt,
        lastSyncError,
        now,
      })
    : null;

  const validLastSyncedAt = toValidDate(syncInfo?.lastSyncedAt ?? lastSyncedAt);
  const lastSyncValue = validLastSyncedAt
    ? `${formatDate(validLastSyncedAt)}${now ? ` (${formatRelativeShort(validLastSyncedAt, now)})` : ""}`
    : "Never";

  const validLastActivityAt = toValidDate(lastActivityAt);
  const validFirstCommitAt = toValidDate(firstCommitAt);

  const snapshot = [
    ...(totalBranches != null
      ? [{ label: "Branches", value: totalBranches, Icon: GitBranch }]
      : []),
    ...(totalContributors != null
      ? [{ label: "Contributors", value: totalContributors, Icon: Users }]
      : []),
    ...(star != null && star > 0
      ? [{ label: "Stars", value: star, Icon: Star }]
      : []),
    ...(forks != null && forks > 0
      ? [{ label: "Forks", value: forks, Icon: GitFork }]
      : []),
  ];

  return (
    <aside
      aria-labelledby="readiness-panel-heading"
      className="project-overview-side project-overview-panel min-w-0 space-y-4"
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <Gauge className="size-4" />
          </span>
          <h2
            id="readiness-panel-heading"
            className="text-foreground text-base font-semibold tracking-tight"
          >
            Repository status
          </h2>
        </div>
        {onOpenDetails && (
          <button
            type="button"
            aria-label="Open repository details"
            title="Open repository details (Shift+D)"
            onClick={onOpenDetails}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-7 shrink-0 items-center justify-center rounded-[var(--gv-radius-sm)] transition-colors duration-150 hover:bg-[var(--ws-surface-inset)] focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none"
          >
            <PanelRight className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </header>

      {/* Index coverage */}
      <div className="project-overview-coverage space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground text-[11px] font-medium tracking-[0.04em] uppercase">
            Index coverage
          </span>
          <span
            className={cn(
              "font-mono text-sm font-semibold tracking-tight tabular-nums",
              health.tone === "ready"
                ? "text-gv-moss"
                : health.tone === "warning"
                  ? "text-gv-amber"
                  : health.tone === "critical"
                    ? "text-gv-ember"
                    : "text-foreground",
            )}
          >
            {coverage !== null
              ? `${coverage.toFixed(coverage < 100 && coverage > 0 ? 1 : 0)}%`
              : health.label}
          </span>
        </div>

        {total > 0 ? (
          <>
            <p className="text-foreground text-xs tabular-nums">
              {formatCount(embedded)} / {formatCount(total)}{" "}
              {total === 1 ? "file" : "files"} indexed
              {hasConsideredSubset && (
                <span className="text-muted-foreground">
                  {" "}
                  ({formatCount(totalFileCount ?? 0)} considered)
                </span>
              )}
            </p>
            <CoverageMeter
              bands={{ embedded, skipped, unconsidered }}
              progress={inFlight ? (embeddingProgress ?? 0) : null}
              remainderLabel={
                isTerminalIndexed
                  ? "Not considered"
                  : embeddingStatus === "failed"
                    ? "Not indexed"
                    : "Remaining"
              }
              showLegend={showLegend}
            />
          </>
        ) : (
          <p className="text-muted-foreground text-xs">{health.headline}</p>
        )}

        {(embeddingStatus === "failed" || embeddingStatus === "partial") &&
          embeddingError && (
            <p
              className={cn(
                "text-xs break-words",
                embeddingStatus === "failed"
                  ? "text-gv-ember"
                  : "text-gv-amber",
              )}
            >
              {embeddingError}
            </p>
          )}

        {economy && (
          <details className="group">
            <summary className="hover:text-foreground inline-flex cursor-pointer list-none items-center gap-1 rounded-[var(--gv-radius-sm)] text-[11px] text-[var(--ws-subtle)] transition-colors duration-150 [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-3 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
              Index details
            </summary>
            <p className="text-muted-foreground mt-1 text-[11px] tabular-nums">
              {formatCount(chunks ?? 0)} chunks · {formatTokens(tokens ?? 0)}{" "}
              tokens · {formatCount(economy.tokensPerChunk)} tok/chunk
            </p>
          </details>
        )}
      </div>

      {/* Sync & history facts */}
      <dl className="project-overview-facts space-y-2.5 text-xs">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground shrink-0">Last sync</dt>
          <dd
            className={cn(
              "min-w-0 text-right font-mono text-[11px] tabular-nums",
              syncInfo?.status === "failed"
                ? "text-gv-ember"
                : syncInfo?.isStale
                  ? "text-gv-amber"
                  : "text-foreground",
            )}
          >
            {lastSyncValue}
          </dd>
        </div>
        {syncInfo?.error && (
          <div>
            <dt className="sr-only">Sync error</dt>
            <dd className="text-gv-ember text-[11px] leading-snug break-words">
              {syncInfo.error}
            </dd>
          </div>
        )}
        {snapshot.map(({ label, value, Icon }) => (
          <div
            key={label}
            className="flex items-center justify-between gap-3"
          >
            <dt className="text-muted-foreground flex items-center gap-1.5">
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </dt>
            <dd className="text-foreground font-mono text-[11px] tabular-nums">
              {formatCount(value)}
            </dd>
          </div>
        ))}
        {validLastActivityAt && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground flex shrink-0 items-center gap-1.5">
              <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Last commit</span>
            </dt>
            <dd className="text-foreground min-w-0 text-right font-mono text-[11px] tabular-nums">
              {formatDate(validLastActivityAt)}
              {now
                ? ` (${formatRelativeShort(validLastActivityAt, now)})`
                : ""}
            </dd>
          </div>
        )}
        {validFirstCommitAt && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground shrink-0">History since</dt>
            <dd className="text-foreground min-w-0 text-right font-mono text-[11px] tabular-nums">
              {formatDate(validFirstCommitAt)}
            </dd>
          </div>
        )}
      </dl>

      {/* Open issues & PRs */}
      <div className="project-overview-side-section border-border border-t pt-4">
        <h3 className="text-muted-foreground mb-1 text-[11px] font-medium tracking-[0.04em] uppercase">
          Open work
        </h3>
        <WorkItems
          work={work}
          isLoading={isWorkLoading}
          hasFailed={workFailed}
          onOpenIssues={onNavigate ? () => onNavigate("issues") : undefined}
          onOpenPullRequests={
            onNavigate ? () => onNavigate("pull-requests") : undefined
          }
        />
      </div>
    </aside>
  );
}

export { ReadinessPanel };
export default memo(ReadinessPanel);
