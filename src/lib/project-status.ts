/**
 * Unified repository sync status vocabulary and freshness resolver.
 *
 * Single source of truth for Overview, Files, header badges, dashboard cards,
 * and backend sync transitions. Pure and client-safe (no DB or server imports).
 *
 * Mirrors the CHECK constraint `projects_sync_status_check` in migration
 * `0018_project_sync_status_and_risk_report.sql`.
 */

import { formatRelativeShort } from "@/shared/lib/format";

export const SYNC_STATUSES = [
  "queued",
  "syncing",
  "ready",
  "stale",
  "failed",
] as const;

export type SyncStatus = (typeof SYNC_STATUSES)[number];

/** Canonical staleness threshold shared by UI status and the Inngest nightly cron. */
export const STALE_RESYNC_AFTER_DAYS = 30;
export const STALE_RESYNC_AFTER_MS =
  STALE_RESYNC_AFTER_DAYS * 24 * 60 * 60 * 1000;

/** Initial grace window for newly created projects before flagging missing sync as stale. */
export const NEVER_SYNCED_GRACE_MS = 24 * 60 * 60 * 1000;

/** Window inside which a completed sync reads as "Synced just now". */
export const JUST_SYNCED_WINDOW_MS = 60 * 60 * 1000;

export function isSyncStatus(value: string | null | undefined): value is SyncStatus {
  return (
    typeof value === "string" &&
    (SYNC_STATUSES as readonly string[]).includes(value)
  );
}

export function normalizeSyncStatus(
  value: string | null | undefined,
): SyncStatus {
  return isSyncStatus(value) ? value : "ready";
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface ProjectSyncStatusInput {
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
  now?: Date;
}

export interface ResolvedProjectSyncStatus {
  status: SyncStatus;
  /** Short, unambiguous human-readable label for badges and headers. */
  label: string;
  /** Secondary explanation (e.g. error message or relative sync time). */
  detail: string | null;
  isStale: boolean;
  lastSyncedAt: Date | null;
  error: string | null;
}

/**
 * Resolves the single authoritative sync status for a project from persisted
 * sync state + timestamps. Never emits `"Stale · —"` when `lastSyncedAt` is null.
 */
export function resolveProjectSyncStatus(
  input: ProjectSyncStatusInput,
): ResolvedProjectSyncStatus {
  const now = input.now ?? new Date();
  const persisted = normalizeSyncStatus(input.syncStatus);
  const lastSyncedAt = toValidDate(input.lastSyncedAt);
  const createdAt = toValidDate(input.createdAt);
  const error = input.lastSyncError?.trim() || null;

  if (persisted === "queued") {
    return {
      status: "queued",
      label: "Sync queued",
      detail: lastSyncedAt
        ? `Last synced ${formatRelativeShort(lastSyncedAt, now)}`
        : "Waiting for background worker",
      isStale: false,
      lastSyncedAt,
      error: null,
    };
  }

  if (persisted === "syncing") {
    return {
      status: "syncing",
      label: "Syncing",
      detail: lastSyncedAt
        ? `Last synced ${formatRelativeShort(lastSyncedAt, now)}`
        : "Pulling repository files",
      isStale: false,
      lastSyncedAt,
      error: null,
    };
  }

  if (persisted === "failed") {
    return {
      status: "failed",
      label: "Sync failed",
      detail: error ?? "Last background sync failed",
      isStale: true,
      lastSyncedAt,
      error,
    };
  }

  if (!lastSyncedAt) {
    const withinGrace =
      createdAt !== null &&
      now.getTime() - createdAt.getTime() < NEVER_SYNCED_GRACE_MS;

    return {
      status: withinGrace ? "queued" : "stale",
      label: "Not synced yet",
      detail: withinGrace
        ? "Initial sync has not completed yet"
        : "No recorded file sync timestamp",
      isStale: !withinGrace,
      lastSyncedAt: null,
      error: null,
    };
  }

  const ageMs = Math.max(0, now.getTime() - lastSyncedAt.getTime());
  const relative = formatRelativeShort(lastSyncedAt, now);

  if (persisted === "stale" || ageMs >= STALE_RESYNC_AFTER_MS) {
    return {
      status: "stale",
      label: `Stale · ${relative}`,
      detail: `Last synced ${relative}`,
      isStale: true,
      lastSyncedAt,
      error: null,
    };
  }

  const label =
    ageMs <= JUST_SYNCED_WINDOW_MS ? "Synced just now" : `Synced ${relative}`;

  return {
    status: "ready",
    label,
    detail: `Last synced ${relative}`,
    isStale: false,
    lastSyncedAt,
    error: null,
  };
}
