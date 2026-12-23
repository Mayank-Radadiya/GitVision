"use client";

/**
 * Commit activity chart built with Recharts v3 + shadcn Chart primitives.
 *
 * - 7 / 30 / 90 day segmented filters with smooth animated indicator
 * - Reuses pre-fetched 7-day data from `getDashboardData` (zero extra call)
 * - Formats x-axis ticks strictly in UTC to match `date_trunc('day', ...)`
 * - Empty chart state displays the last known commit date + "Sync now" action
 *   (opening a quick repo picker popover when the user has > 1 repo).
 */

import { memo, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { BarChart3, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/src/lib/trpc/client";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/shared/components/ui/chart";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import {
  useCommitChart,
  useCommitChartWindow,
  useLastCommitDate,
  useUserProjects,
} from "@/features/dashboard/hooks/use-dashboard";
import { CHART_WINDOWS } from "@/features/dashboard/constants/dashboard.constants";
import type { ChartWindowDays } from "@/features/dashboard/types/dashboard.types";

const chartConfig = {
  commits: {
    label: "Commits",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

/** Parse a `YYYY-MM-DD` UTC key without local timezone shifting. */
function parseUtcDay(dateStr: string): Date {
  const parts = dateStr.split("-").map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!));
  }
  return new Date(dateStr);
}

function formatUtcAxisLabel(dateStr: string, days: ChartWindowDays): string {
  const d = parseUtcDay(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (days === 7) {
    return d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatUtcFullDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function densifyUtcClient(
  data: { date: string; commits: number }[],
  days: ChartWindowDays,
): { date: string; commits: number }[] {
  const byDay = new Map(data.map((d) => [d.date.slice(0, 10), d.commits]));
  const now = new Date();
  const endUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = new Date(endUtc);
  start.setUTCDate(start.getUTCDate() - (days - 1));

  const out: { date: string; commits: number }[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= endUtc) {
    const key = cursor.toISOString().slice(0, 10);
    out.push({ date: key, commits: byDay.get(key) ?? 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function CommitChart() {
  const reduced = useReducedMotion();
  const utils = trpc.useUtils();
  const [days, setDays] = useState<ChartWindowDays>(7);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const defaultQuery = useCommitChart();
  const windowedQuery = useCommitChartWindow(days);
  const { data: lastCommitDate } = useLastCommitDate();
  const { data: projects } = useUserProjects();

  const isLoading =
    days === 7 ? defaultQuery.isLoading : windowedQuery.isLoading;
  const isError =
    days === 7 ? defaultQuery.isError : windowedQuery.isError;
  const rawData = days === 7 ? defaultQuery.data : windowedQuery.data;

  const chartData = useMemo(
    () => densifyUtcClient(rawData ?? [], days),
    [rawData, days],
  );

  const totalCommits = useMemo(
    () => chartData.reduce((sum, d) => sum + d.commits, 0),
    [chartData],
  );

  const maxCommits = useMemo(
    () => chartData.reduce((max, d) => Math.max(max, d.commits), 0),
    [chartData],
  );
  const yAxisWidth =
    maxCommits >= 10000 ? 52 : maxCommits >= 1000 ? 44 : maxCommits >= 100 ? 36 : 28;

  const hasCommits = totalCommits > 0;
  const repoList = projects ?? [];
  const formattedLastCommit = formatUtcFullDate(lastCommitDate);

  const resync = trpc.project.resync.useMutation({
    onSuccess: () => {
      setPickerOpen(false);
      toast.success("Sync queued. Commits will refresh shortly.");
      void utils.project.getDashboardData.invalidate();
      void utils.project.getCommitChart.invalidate();
    },
    onError: (error) => {
      toast.error(error.message || "Couldn't start sync.");
    },
    onSettled: () => setSyncingId(null),
  });

  const triggerSync = (projectId: string) => {
    if (syncingId) return;
    setSyncingId(projectId);
    resync.mutate({ projectId });
  };

  return (
    <section
      aria-labelledby="commit-activity-heading"
      className="border-border bg-card rounded-2xl border p-5 transition-colors duration-200 hover:border-blue-500/25"
    >
      {/* Header + 7/30/90 filter */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <BarChart3
            className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2
              id="commit-activity-heading"
              className="text-foreground truncate text-sm font-semibold tracking-tight"
            >
              Commit Activity
            </h2>
            {!isLoading && !isError && hasCommits && (
              <p className="text-muted-foreground text-xs leading-snug tabular-nums">
                {totalCommits.toLocaleString("en-US")}{" "}
                {totalCommits === 1 ? "commit" : "commits"} in last {days} days
              </p>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Commit chart timeframe"
          className="border-border bg-background/80 inline-flex shrink-0 rounded-lg border p-0.5"
        >
          {CHART_WINDOWS.map((win) => {
            const active = days === win;
            return (
              <button
                key={win}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDays(win)}
                className={cn(
                  "focus-visible:ring-ring relative cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="commit-chart-window-pill"
                    transition={{ duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md border border-blue-500/30 bg-blue-500/12 shadow-xs"
                  />
                )}
                <span className="relative z-10">{win}d</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      {isLoading ? (
        <Skeleton className="h-36 w-full rounded-xl" />
      ) : isError ? (
        <p className="text-muted-foreground py-6 text-center text-xs leading-relaxed">
          Couldn&apos;t load commit activity right now.
        </p>
      ) : !hasCommits ? (
        <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
          <p className="text-muted-foreground text-xs font-medium">
            No commits in the last {days} days
          </p>
          {/* Subtle faint baseline bars mirroring the calm empty-state aesthetic */}
          <div aria-hidden="true" className="mt-1 flex items-end gap-1.5">
            {Array.from({ length: 7 }, (_, i) => (
              <span
                key={i}
                className="bg-secondary/90 h-1.5 w-6 rounded-sm"
              />
            ))}
          </div>
          {formattedLastCommit && (
            <p className="text-muted-foreground mt-1 text-[11px] leading-snug">
              Last commit on {formattedLastCommit} (UTC)
            </p>
          )}

          {repoList.length === 1 && (
            <button
              type="button"
              disabled={syncingId !== null}
              onClick={() => triggerSync(repoList[0]!.id)}
              className="mt-1 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-blue-500/25 bg-blue-500/10 px-2.5 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors duration-150 hover:bg-blue-500/15 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:text-blue-300"
            >
              <RefreshCw
                className={cn("h-3 w-3 shrink-0", syncingId && "animate-spin")}
                aria-hidden="true"
              />
              Sync now
            </button>
          )}

          {repoList.length > 1 && (
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="mt-1 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-blue-500/25 bg-blue-500/10 px-2.5 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors duration-150 hover:bg-blue-500/15 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none dark:text-blue-300"
                >
                  <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Sync now
                </button>
              </PopoverTrigger>
              <PopoverContent align="center" className="w-60 p-2">
                <p className="text-muted-foreground px-2 py-1 text-xs font-medium">
                  Choose a repository to sync
                </p>
                <ul className="mt-1 max-h-60 space-y-0.5 overflow-y-auto">
                  {repoList.map((repo) => (
                    <li key={repo.id}>
                      <button
                        type="button"
                        disabled={syncingId !== null}
                        onClick={() => triggerSync(repo.id)}
                        className="text-foreground hover:bg-secondary focus-visible:ring-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                      >
                        <span className="min-w-0 truncate">{repo.projectName}</span>
                        {syncingId === repo.id && (
                          <RefreshCw
                            className="h-3 w-3 shrink-0 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          )}
        </div>
      ) : (
        <ChartContainer config={chartConfig} className="aspect-auto h-40 w-full">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.5} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={days === 7 ? 8 : 24}
              tickFormatter={(value: string) => formatUtcAxisLabel(value, days)}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              tickMargin={6}
              width={yAxisWidth}
              tickFormatter={(value: number) => value.toLocaleString("en-US")}
            />
            <ChartTooltip
              cursor={{ fill: "rgb(59 130 246 / 0.1)" }}
              content={
                <ChartTooltipContent
                  indicator="line"
                  labelFormatter={(label) =>
                    formatUtcFullDate(
                      typeof label === "string" ? parseUtcDay(label) : null,
                    ) ?? String(label ?? "")
                  }
                />
              }
            />
            <Bar
              dataKey="commits"
              fill="var(--color-commits)"
              radius={[5, 5, 0, 0]}
              maxBarSize={days === 7 ? 28 : 16}
              isAnimationActive={!reduced}
              animationDuration={220}
            />
          </BarChart>
        </ChartContainer>
      )}
    </section>
  );
}

export default memo(CommitChart);
