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

/** Matches `STALE_RESYNC_AFTER_DAYS` in `src/lib/inngest/functions.ts`. */
export const STALE_RESYNC_AFTER_DAYS = 30;
export const STALE_RESYNC_AFTER_MS = STALE_RESYNC_AFTER_DAYS * 24 * 60 * 60 * 1000;

/** A never-synced repo is only flagged after its initial 24h window. */
export const NEVER_SYNCED_GRACE_MS = 24 * 60 * 60 * 1000;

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
