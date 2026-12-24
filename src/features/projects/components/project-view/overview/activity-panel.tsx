"use client";

import { memo } from "react";
import { motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Minus,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { formatCount, formatDelta } from "@/shared/lib/format";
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

const TREND_ICON = {
  up: ArrowUpRight,
  down: ArrowDownRight,
  flat: Minus,
  new: ArrowUpRight,
  idle: Minus,
};

interface ActivityPanelProps {
  series: ActivityPoint[];
  prior?: ActivityPoint[];
  summary?: ActivitySummary;
  days: ActivityWindow;
  requestedDays?: ActivityWindow;
  onWindowChange: (days: ActivityWindow) => void;
  onRefresh?: () => void;
  onOpenCommits?: () => void;
  isLoading?: boolean;
  isFetching?: boolean;
  hasFailed?: boolean;
}

function ActivityPanel({
  series,
  prior,
  summary,
  days,
  requestedDays = days,
  onWindowChange,
  onRefresh,
  onOpenCommits,
  isLoading,
  isFetching,
  hasFailed,
}: ActivityPanelProps) {
  const trend = summary ? describeTrend(summary) : null;
  const TrendIcon = trend && TREND_ICON[trend.direction];
  const empty = !series.some((point) => point.commits > 0);
  const priorCount =
    summary?.priorWindowCommits ??
    prior?.reduce((total, point) => total + point.commits, 0) ??
    0;

  return (
    <section
      aria-label="Commit activity"
      className={cn(
        "project-overview-card",
        "project-overview-chart",
        "min-w-0 p-4 sm:p-5",
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-foreground text-base font-semibold tracking-tight">
            Commit activity
          </h2>
          <p className="text-muted-foreground mt-0.5 text-xs">
            Daily totals in UTC
          </p>
        </div>
        <div className="flex items-center gap-1">
          <ActivityWindowControl
            days={requestedDays}
            onChange={onWindowChange}
          />
          {onRefresh && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onRefresh}
              disabled={isFetching}
              aria-label="Refresh project insights"
              title="Refresh project insights"
              className="text-muted-foreground size-8 rounded-lg"
            >
              <RefreshCw
                className={cn(
                  "size-3.5",
                  isFetching && "motion-safe:animate-spin",
                )}
                aria-hidden="true"
              />
            </Button>
          )}
        </div>
      </header>

      <div
        aria-busy={Boolean(isFetching || isLoading)}
        className={cn(
          "mt-4 transition-opacity duration-200",
          isFetching && !isLoading && "opacity-80",
        )}
      >
        {isLoading ? (
          <Skeleton className="h-[204px] w-full rounded-lg" />
        ) : hasFailed || (!summary && series.length === 0) ? (
          <p className="text-muted-foreground rounded-lg bg-[var(--ws-surface-inset)] px-4 py-5 text-xs">
            Commit activity couldn’t be loaded.
          </p>
        ) : empty ? (
          <div className="flex flex-wrap items-start gap-3 rounded-lg bg-[var(--ws-surface-inset)] p-3.5 sm:p-4">
            <span
              className="bg-card border-border text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md border"
              aria-hidden="true"
            >
              <CalendarClock className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-foreground text-sm font-medium">
                No commits recorded in the last {days} days
              </p>
              {priorCount > 0 && (
                <p className="text-muted-foreground mt-1 text-xs">
                  {formatCount(priorCount)}{" "}
                  {priorCount === 1 ? "commit" : "commits"} landed in the
                  previous {days} days.
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {requestedDays !== 90 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onWindowChange(90)}
                    className="h-8 rounded-md text-xs"
                  >
                    Switch to 90d
                  </Button>
                )}
                {onOpenCommits && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onOpenCommits}
                    className="h-8 gap-1 rounded-md text-xs"
                  >
                    View commits
                    <ArrowRight className="size-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pb-2">
              {trend && TrendIcon && summary && (
                <p className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                  <TrendIcon className="size-3.5" aria-hidden="true" />
                  <span>{trend.label}</span>
                  <span className="text-[var(--ws-subtle)]">
                    {summary.activeDays} active{" "}
                    {summary.activeDays === 1 ? "day" : "days"}
                  </span>
                </p>
              )}
              <ul className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <li className="flex items-center gap-1.5">
                  <span
                    className="h-0.5 w-3 rounded bg-[var(--ws-accent-text)]"
                    aria-hidden="true"
                  />
                  Current {days} days
                </li>
                {Boolean(prior?.length) && (
                  <li className="flex items-center gap-1.5">
                    <span
                      className="w-3 border-t border-dashed border-[var(--overview-chart-previous)]"
                      aria-hidden="true"
                    />
                    Previous {days} days
                  </li>
                )}
              </ul>
            </div>
            <ActivityChart height={204} series={series} prior={prior} />
          </>
        )}
      </div>
      {isFetching && !isLoading && (
        <span role="status" className="sr-only">
          Updating activity
        </span>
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
      className="border-border flex rounded-lg border bg-[var(--ws-surface-inset)] p-0.5"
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
