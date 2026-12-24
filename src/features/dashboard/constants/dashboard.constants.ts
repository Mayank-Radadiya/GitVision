/**
 * Dashboard constants — configuration, sort options, and thresholds.
 * Keep all magic values here to maintain a single source of truth.
 */

import type {
  ChartWindowDays,
  ProjectSortOption,
} from "../types/dashboard.types";

// ─── Sort Options ────────────────────────────────────────────────────────────

export const SORT_OPTIONS: ProjectSortOption[] = [
  { value: "recent", label: "Most Recent" },
  { value: "name", label: "Name (A–Z)" },
  { value: "commits", label: "Most Commits" },
  { value: "synced", label: "Recently Synced" },
];

// ─── Thresholds ──────────────────────────────────────────────────────────────

/** Re-exported from `src/lib/project-status.ts` so UI and cron share one value. */
export {
  STALE_RESYNC_AFTER_DAYS,
  STALE_RESYNC_AFTER_MS,
  NEVER_SYNCED_GRACE_MS,
} from "@/src/lib/project-status";

/** Credits threshold for warning/attention state (matches sidebar). */
export const LOW_CREDITS_THRESHOLD = 20;

/** Fallback claim top-up amount shown before claim status loads (matches `CLAIM_AMOUNT`). */
export const DEFAULT_CLAIM_AMOUNT = 50;

/** Skeleton count for loading states */
export const SKELETON_COUNT = 4;

/** Default days to show in commit chart */
export const CHART_DAYS: ChartWindowDays = 7;

/** Available filter windows for the commit activity chart */
export const CHART_WINDOWS: ChartWindowDays[] = [7, 30, 90];
