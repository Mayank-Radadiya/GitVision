import { STALE_RESYNC_AFTER_MS } from "@/src/lib/project-status";
import type { ProjectWindow } from "../components/project-view/workspace-navigation";

const DAY = 86_400_000;
export function activityBounds(days: ProjectWindow, now: Date) {
  const midnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return {
    currentStart: new Date(midnight - (days - 1) * DAY).toISOString(),
    currentEnd: now.toISOString(),
    previousStart: new Date(midnight - (days * 2 - 1) * DAY).toISOString(),
    previousEnd: new Date(now.getTime() - days * DAY).toISOString(),
  };
}

export function buildActivity(
  days: ProjectWindow,
  bounds: ReturnType<typeof activityBounds>,
  rows: { date: string; commits: number }[],
  recorded: number,
  imported: number,
  lastActivityAt: string | null,
) {
  const counts = new Map(rows.map((row) => [row.date, Number(row.commits)]));
  const seriesFor = (start: string) =>
    Array.from({ length: days }, (_, i) => {
      const date = new Date(Date.parse(start) + i * DAY)
        .toISOString()
        .slice(0, 10);
      return counts.get(date) ?? 0;
    });
  const series = seriesFor(bounds.currentStart);
  const priorSeries = seriesFor(bounds.previousStart);
  const total = (points: typeof series) =>
    points.reduce((sum, point) => sum + point, 0);
  const commitsInWindow = total(series),
    priorWindowCommits = total(priorSeries);
  const incomplete = recorded !== imported;
  return {
    days,
    ...bounds,
    series,
    priorSeries,
    lastActivityAt,
    incomplete,
    totals: {
      commitsInWindow,
      priorWindowCommits,
      activeDays: series.filter((p) => p > 0).length,
    },
    deltaPercent:
      incomplete || !priorWindowCommits
        ? null
        : Math.round(
            (100 * (commitsInWindow - priorWindowCommits)) / priorWindowCommits,
          ),
  };
}

type Status = {
  embeddingStatus: string;
  syncStatus: string;
  lastSyncedAt: string | null;
  asOf: string;
  hasError: boolean;
};
export function readiness(s: Status, eligible: number, indexed: number) {
  const state = ():
    "syncing" | "error" | "indexing" | "needs-sync" | "ready" | "partial" => {
    if (s.syncStatus === "failed") return "error";
    if (s.syncStatus === "queued" || s.syncStatus === "syncing")
      return "syncing";
    if (s.embeddingStatus === "failed" || s.hasError) return "error";
    if (s.embeddingStatus === "processing" || s.embeddingStatus === "pending")
      return "indexing";
    const age = s.lastSyncedAt
      ? Date.parse(s.asOf) - Date.parse(s.lastSyncedAt)
      : NaN;
    if (
      s.syncStatus !== "ready" ||
      !(age >= 0 && age < STALE_RESYNC_AFTER_MS) ||
      !indexed ||
      indexed > eligible
    )
      return "needs-sync";
    if (s.embeddingStatus === "partial") return "partial";
    return s.embeddingStatus === "completed" && indexed === eligible
      ? "ready"
      : "needs-sync";
  };
  const result = state();
  return {
    state: result,
    canAskAI: result === "ready" || result === "partial",
  };
}
