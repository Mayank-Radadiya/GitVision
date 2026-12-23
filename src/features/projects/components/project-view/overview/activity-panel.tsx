"use client";

import { memo } from "react";
import { motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Loader2,
  Minus,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { formatCompact, formatCount, formatDelta } from "@/shared/lib/format";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { ActivityChart, type ActivityPoint } from "../charts/activity-chart";

export const ACTIVITY_WINDOWS = [7, 30, 90] as const;
export type ActivityWindow = (typeof ACTIVITY_WINDOWS)[number];

export interface ActivitySummary {
  commitsInWindow: number;
  priorWindowCommits: number;
  activeDays: number;
}

/**
 * The direction of the trend, as a value rather than a rendered icon.
 *
 * `new` is its own case because it is not a magnitude: activity where there was
 * none cannot be expressed as a ratio, so the UI must not try.
 */
export type TrendDirection = "up" | "down" | "flat" | "new" | "idle";

export function describeTrend(summary: ActivitySummary): {
  direction: TrendDirection;
  /** Percentage change, or `null` when there is no meaningful ratio. */
  fraction: number | null;
  label: string;
} {
  const { commitsInWindow, priorWindowCommits } = summary;
  if (commitsInWindow === 0 && priorWindowCommits === 0) {
    return { direction: "idle", fraction: null, label: "No activity" };
  }
  if (priorWindowCommits === 0) {
    return { direction: "new", fraction: null, label: "New activity" };
  }
  const fraction = (commitsInWindow - priorWindowCommits) / priorWindowCommits;
  const rounded = Math.round(fraction * 100);
  if (rounded === 0) {
    return { direction: "flat", fraction: 0, label: "Unchanged" };
  }
  return {
    direction: rounded > 0 ? "up" : "down",
    fraction,
    label: `${formatDelta(fraction)} vs previous`,
  };
}

const TREND_STYLE: Record<
  TrendDirection,
  { className: string; Icon: typeof ArrowUpRight }
> = {
  up: { className: "text-gv-moss", Icon: ArrowUpRight },
  down: { className: "text-gv-ember", Icon: ArrowDownRight },
  flat: { className: "text-muted-foreground", Icon: Minus },
  new: { className: "text-[var(--ws-accent-text)]", Icon: ArrowUpRight },
  idle: { className: "text-muted-foreground", Icon: Minus },
};

interface ActivityPanelProps {
  series: ActivityPoint[];
  prior?: ActivityPoint[];
  summary?: ActivitySummary;
  days: ActivityWindow;
  onWindowChange: (days: ActivityWindow) => void;
  onSync?: () => void;
  isSyncing?: boolean;
  onOpenCommits?: () => void;
  isLoading?: boolean;
  isFetching?: boolean;
  hasFailed?: boolean;
  showWindowControl?: boolean;
}

function ActivityPanel({
  series,
  prior,
  summary,
  days,
  onWindowChange,
  onSync,
  isSyncing,
  onOpenCommits,
  isLoading,
  isFetching,
  hasFailed,
  showWindowControl = true,
}: ActivityPanelProps) {
  const trend = summary
    ? describeTrend(summary)
    : { direction: "idle" as const, fraction: null, label: "" };
  const style = TREND_STYLE[trend.direction];
  const isEmptyWindow =
    !isLoading &&
    !hasFailed &&
    (series.length === 0 || series.every((point) => point.commits === 0));
  const hasPriorActivity =
    Boolean(prior?.some((point) => point.commits > 0)) ||
    (summary?.priorWindowCommits ?? 0) > 0;
  const showSummaryFooter =
    !isLoading &&
    !hasFailed &&
    summary &&
    !(summary.commitsInWindow === 0 && summary.priorWindowCommits === 0);

  return (
    <section
      aria-label="Commit activity"
      className="flex h-full min-w-0 flex-col justify-between gap-4"
    >
      <div className="space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-foreground text-sm font-semibold tracking-tight">
              Commit activity
            </h3>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={cn(
                  "font-mono text-3xl leading-none font-semibold tracking-tight tabular-nums",
                  summary?.commitsInWindow === 0
                    ? "text-[var(--ws-subtle)]"
                    : "text-foreground",
                )}
              >
                {isLoading || !summary || hasFailed
                  ? "—"
                  : formatCompact(summary.commitsInWindow)}
              </span>
              <span className="text-muted-foreground text-xs">
                {days === 7 ? "commits this week" : `commits / ${days}d`}
              </span>
            </div>
            {!hasFailed && (
              <p
                className={cn(
                  "mt-1.5 flex items-center gap-1 text-xs font-medium",
                  style.className,
                )}
              >
                <style.Icon className="size-3" aria-hidden="true" />
                {trend.label}
                {summary && summary.commitsInWindow > 0 && (
                  <span className="text-muted-foreground font-normal">
                    {" · "}
                    {summary.activeDays} active{" "}
                    {summary.activeDays === 1 ? "day" : "days"}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-col items-end gap-2.5">
            {showWindowControl && (
              <ActivityWindowControl days={days} onChange={onWindowChange} />
            )}
            <div className="flex h-5 items-center gap-3">
              {isFetching && !isLoading && (
                <Loader2
                  className="text-[var(--ws-accent-text)] size-3.5 animate-spin motion-reduce:animate-none"
                  aria-label="Updating"
                />
              )}
              {!isEmptyWindow && !isLoading && !hasFailed && (
                <div
                  className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
                  aria-hidden="true"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="bg-[var(--ws-accent-text)] h-2 w-2 rounded-xs" />
                    Current
                  </span>
                  {prior?.length ? (
                    <span className="flex items-center gap-1.5">
                      <span className="border-muted-foreground w-3 border-t border-dashed" />
                      Previous
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </header>

        <div
          className={cn(
            "relative transition-opacity duration-200",
            isFetching && !isLoading && "opacity-65",
          )}
        >
          {isLoading ? (
            <Skeleton className="h-[212px] w-full rounded-lg" />
          ) : hasFailed ? (
            <p
              role="status"
              className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground rounded-lg border px-4 py-10 text-center text-xs"
            >
              Commit activity couldn’t be loaded. The rest of this project is
              unaffected.
            </p>
          ) : isEmptyWindow ? (
            <div className="border-border bg-[var(--ws-surface-inset)]/45 flex min-h-[148px] flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center">
              <span
                className="border-border bg-card text-muted-foreground mb-2.5 flex size-9 items-center justify-center rounded-lg border"
                aria-hidden="true"
              >
                <CalendarClock className="size-4" />
              </span>
              <p className="text-foreground text-sm font-medium">
                No commits recorded in the last {days} days
              </p>
              <p className="text-muted-foreground mt-1 max-w-sm text-xs leading-relaxed">
                {hasPriorActivity && (summary?.priorWindowCommits ?? 0) > 0
                  ? `${formatCount(summary!.priorWindowCommits)} ${summary!.priorWindowCommits === 1 ? "commit" : "commits"} landed in the previous ${days} days. Expand the range or inspect full commit history.`
                  : hasPriorActivity
                    ? "Activity landed in the previous period. Expand the range or inspect full commit history."
                    : "This repository has been quiet in this timeframe."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {days !== 90 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onWindowChange(90)}
                    className="h-7 rounded-md text-xs transition-all duration-150 active:scale-[0.98]"
                  >
                    Switch to 90d
                  </Button>
                )}
                {onSync && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isSyncing}
                    onClick={onSync}
                    className="h-7 gap-1.5 rounded-md text-xs transition-all duration-150 active:scale-[0.98]"
                  >
                    <RefreshCw
                      className={cn(
                        "size-3",
                        isSyncing &&
                          "animate-spin motion-reduce:animate-none",
                      )}
                      aria-hidden="true"
                    />
                    {isSyncing ? "Queueing…" : "Sync now"}
                  </Button>
                )}
                {onOpenCommits && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onOpenCommits}
                    className="text-muted-foreground hover:text-foreground h-7 gap-1 rounded-md text-xs"
                  >
                    Commits
                    <ArrowRight className="size-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <ActivityChart height={212} series={series} prior={prior} />
          )}
        </div>
      </div>

      {showSummaryFooter && (
        <dl className="border-border grid grid-cols-3 gap-3 border-t pt-3.5">
          <div>
            <dt className="text-muted-foreground text-[11px]">Active days</dt>
            <dd className="mt-1 font-mono text-sm font-medium tabular-nums">
              {summary.activeDays}
              <span className="text-[var(--ws-subtle)] font-normal">
                {" "}
                / {days}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[11px]">Daily average</dt>
            <dd className="mt-1 font-mono text-sm font-medium tabular-nums">
              {(summary.commitsInWindow / days).toFixed(1)}
              <span className="text-[var(--ws-subtle)] font-sans font-normal">
                {" "}
                commits
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[11px]">
              Previous {days} days
            </dt>
            <dd className="mt-1 font-mono text-sm font-medium tabular-nums">
              {formatCount(summary.priorWindowCommits)}
              <span className="text-[var(--ws-subtle)] font-sans font-normal">
                {" "}
                commits
              </span>
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}

export { ActivityPanel };
export default memo(ActivityPanel);

export function ActivityWindowControl({
  days,
  onChange,
  disabled,
}: {
  days: ActivityWindow;
  onChange: (days: ActivityWindow) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Activity window"
      className="border-border bg-[var(--ws-surface-inset)] flex rounded-lg border p-0.5"
    >
      {ACTIVITY_WINDOWS.map((value) => {
        const active = days === value;
        return (
          <button
            key={value}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(value)}
            className={cn(
              "relative rounded-md px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-colors duration-150 disabled:opacity-50",
              active
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId="activity-window-pill"
                className="border-border bg-card absolute inset-0 rounded-md border shadow-xs"
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
            <span className="relative z-10">{value}d</span>
          </button>
        );
      })}
    </div>
  );
}
