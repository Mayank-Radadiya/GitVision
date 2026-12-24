"use client";

import { memo } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Minus,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  formatCount,
  formatDelta,
  formatRelativeShort,
} from "@/shared/lib/format";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import type { ActivityPoint } from "../charts/activity-chart";
import { useNow } from "./use-now";

const ActivityChart = dynamic(
  () => import("../charts/activity-chart").then((mod) => mod.ActivityChart),
  {
    ssr: false,
    loading: () => (
      <Skeleton className="h-[204px] w-full rounded-[var(--gv-radius-md)]" />
    ),
  },
);

export const ACTIVITY_WINDOWS = [7, 30, 90] as const;
export type ActivityWindow = (typeof ACTIVITY_WINDOWS)[number];

export interface ActivitySummary {
  commitsInWindow: number;
  priorWindowCommits: number;
  activeDays: number;
  deltaPercent?: number | null;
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
  const rounded = summary.deltaPercent ?? Math.round(fraction * 100);
  if (rounded === 0) {
    return { direction: "flat", fraction: 0, label: "Unchanged" };
  }
  return {
    direction: rounded > 0 ? "up" : "down",
    fraction,
    label: `${formatDelta(rounded / 100)} vs previous`,
  };
}

const MS_90_DAYS = 90 * 24 * 60 * 60 * 1000;

export function shouldOffer90dWindow(input: {
  requestedDays: ActivityWindow;
  lastActivityAt?: Date | string | null;
  priorCount: number;
  now: Date | null;
}): boolean {
  if (input.requestedDays === 90) return false;
  // Prior window of 7d or 30d sits wholly inside 90d, so non-zero prior commits
  // are guaranteed to appear when expanding to 90d.
  if (input.priorCount > 0 && input.requestedDays <= 30) return true;
  if (!input.lastActivityAt || !input.now) return false;
  const lastDate =
    input.lastActivityAt instanceof Date
      ? input.lastActivityAt
      : new Date(input.lastActivityAt);
  if (Number.isNaN(lastDate.getTime())) return false;
  const today = Date.UTC(
    input.now.getUTCFullYear(),
    input.now.getUTCMonth(),
    input.now.getUTCDate(),
  );
  return (
    lastDate.getTime() <= input.now.getTime() &&
    lastDate.getTime() >= today - MS_90_DAYS + 86400000
  );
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
  lastActivityAt?: Date | string | null;
  /** Optional clock override for deterministic rendering and tests. */
  now?: Date;
  onWindowChange: (days: ActivityWindow) => void;
  onRefresh?: () => void;
  onOpenCommits?: () => void;
  isLoading?: boolean;
  isFetching?: boolean;
  hasFailed?: boolean;
  incomplete?: boolean;
  className?: string;
}

function ActivityPanel({
  series,
  prior,
  summary,
  days,
  requestedDays = days,
  lastActivityAt,
  now: nowProp,
  onWindowChange,
  onRefresh,
  onOpenCommits,
  isLoading,
  isFetching,
  hasFailed,
  incomplete,
  className,
}: ActivityPanelProps) {
  const clockNow = useNow();
  const effectiveNow = nowProp ?? clockNow;
  const trend = summary && !incomplete ? describeTrend(summary) : null;
  const TrendIcon = trend && TREND_ICON[trend.direction];
  const empty = !series.some((point) => point.commits > 0);
  const priorCount =
    summary?.priorWindowCommits ??
    prior?.reduce((total, point) => total + point.commits, 0) ??
    0;
  const parsedLastActivity = lastActivityAt
    ? lastActivityAt instanceof Date
      ? lastActivityAt
      : new Date(lastActivityAt)
    : null;
  const hasValidLastActivity = Boolean(
    parsedLastActivity && !Number.isNaN(parsedLastActivity.getTime()),
  );
  const offer90d = shouldOffer90dWindow({
    requestedDays,
    lastActivityAt: parsedLastActivity,
    priorCount,
    now: effectiveNow,
  });

  return (
    <section
      aria-label="Commit activity"
      className={cn(
        "project-overview-panel project-overview-chart min-w-0",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            className="project-overview-panel-icon mt-0.5 inline-flex shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <Activity className="size-4" />
          </span>
          <div>
            <h2 className="text-foreground text-base font-semibold tracking-tight">
              Commit activity
            </h2>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {incomplete
                ? "Partial commit history · UTC"
                : "Recorded commits · UTC"}
            </p>
          </div>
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
              aria-label="Refresh commit activity"
              title="Refresh commit activity"
              className="text-muted-foreground size-8 rounded-[var(--gv-radius-md)]"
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

      {incomplete && (
        <p className="text-muted-foreground mt-2 text-xs">
          Only imported commits are shown. Comparisons may be incomplete.
        </p>
      )}
      <div
        aria-busy={Boolean(isFetching || isLoading)}
        className={cn(
          "mt-3 transition-opacity duration-150 motion-reduce:transition-none",
          isFetching && !isLoading && "opacity-80",
        )}
      >
        {isLoading ? (
          <Skeleton className="h-[204px] w-full rounded-[var(--gv-radius-md)]" />
        ) : hasFailed || (!summary && series.length === 0) ? (
          <p className="text-muted-foreground rounded-[var(--gv-radius-md)] bg-[var(--ws-surface-inset)] px-3.5 py-4 text-xs">
            Commit activity couldn’t be loaded.
          </p>
        ) : empty ? (
          <div className="overview-quiet flex flex-wrap items-center gap-3 rounded-[var(--gv-radius-md)] bg-[var(--ws-surface-inset)] px-3.5 py-3">
            <CalendarClock
              className="text-muted-foreground size-4 shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-foreground text-xs font-medium">
                No recent activity
              </p>
              <p className="text-muted-foreground mt-0.5 text-xs">
                {hasValidLastActivity
                  ? `No commits recorded in the last ${days} days. Last commit ${parsedLastActivity!.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}${effectiveNow ? ` (${formatRelativeShort(parsedLastActivity!, effectiveNow)})` : ""}.`
                  : `No commits recorded in the last ${days} days.`}
                {priorCount > 0 &&
                  ` ${formatCount(priorCount)} ${priorCount === 1 ? "commit" : "commits"} landed in the previous ${days} days.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {offer90d && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onWindowChange(90)}
                  className="h-7 rounded-[var(--gv-radius-md)] text-xs"
                >
                  Switch to 90d
                </Button>
              )}
              {onOpenCommits && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onOpenCommits}
                  className="h-7 gap-1 rounded-[var(--gv-radius-md)] text-xs"
                >
                  View commit history
                  <ArrowRight className="size-3" aria-hidden="true" />
                </Button>
              )}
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
            <ActivityChart
              key={days}
              height={204}
              series={series}
              prior={prior}
            />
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
      className="border-border flex rounded-[var(--gv-radius-md)] border bg-[var(--ws-surface-inset)] p-0.5"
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
              "relative rounded-[var(--gv-radius-sm)] px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-colors duration-150 disabled:opacity-50 motion-reduce:transition-none",
              active
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId="activity-window-pill"
                className="border-border bg-card absolute inset-0 rounded-[var(--gv-radius-sm)] border"
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
            <span className="relative z-10">{value}d</span>
          </button>
        );
      })}
    </div>
  );
}
