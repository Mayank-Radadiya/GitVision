"use client";

import { memo } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/lib/utils";
import {
  normalizeSyncStatus,
  resolveProjectSyncStatus,
  type ResolvedProjectSyncStatus,
  type SyncStatus,
} from "@/src/lib/project-status";
import { useNow } from "./overview/use-now";

export interface SyncStatusToneClasses {
  badge: string;
  text: string;
  dot: string;
}

export const SYNC_STATUS_TONE_CLASSES: Record<
  SyncStatus,
  SyncStatusToneClasses
> = {
  ready: {
    badge: "text-gv-moss border-[var(--ws-ok-border)] bg-[var(--ws-ok-bg)]",
    text: "text-gv-moss",
    dot: "bg-gv-moss",
  },
  queued: {
    badge:
      "text-muted-foreground border-border bg-[var(--ws-surface-inset)]",
    text: "text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  syncing: {
    badge:
      "text-[var(--ws-accent-text)] border-[var(--ws-accent-border)] bg-[var(--ws-accent-soft)]",
    text: "text-[var(--ws-accent-text)]",
    dot: "bg-[var(--ws-accent-text)]",
  },
  stale: {
    badge:
      "text-gv-amber border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)]",
    text: "text-gv-amber",
    dot: "bg-gv-amber",
  },
  failed: {
    badge: "text-gv-ember border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)]",
    text: "text-gv-ember",
    dot: "bg-gv-ember",
  },
};

export interface ProjectStatusBadgeProps {
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
  /** Optional clock override for deterministic rendering and tests. */
  now?: Date;
  variant?: "badge" | "inline";
  className?: string;
}

function resolveStableStatus(
  props: Omit<ProjectStatusBadgeProps, "variant" | "className">,
  effectiveNow: Date | null,
): ResolvedProjectSyncStatus {
  if (effectiveNow) {
    return resolveProjectSyncStatus({
      syncStatus: props.syncStatus,
      lastSyncedAt: props.lastSyncedAt,
      createdAt: props.createdAt,
      lastSyncError: props.lastSyncError,
      now: effectiveNow,
    });
  }

  // SSR / pre-mount fallback: avoid relative-time hydration drift while
  // keeping non-time-dependent states exact.
  const persisted = normalizeSyncStatus(props.syncStatus);
  const parsedLastSynced = props.lastSyncedAt
    ? new Date(props.lastSyncedAt)
    : null;
  const lastSyncedAt =
    parsedLastSynced && !Number.isNaN(parsedLastSynced.getTime())
      ? parsedLastSynced
      : null;

  if (persisted === "queued") {
    return {
      status: "queued",
      label: "Sync queued",
      detail: lastSyncedAt ? null : "Waiting for background worker",
      isStale: false,
      lastSyncedAt,
      error: null,
    };
  }

  if (persisted === "syncing") {
    return {
      status: "syncing",
      label: "Syncing",
      detail: lastSyncedAt ? null : "Pulling repository files",
      isStale: false,
      lastSyncedAt,
      error: null,
    };
  }

  if (persisted === "failed") {
    const error = props.lastSyncError?.trim() || null;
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
    return {
      status: "queued",
      label: "Not synced yet",
      detail: "No recorded file sync timestamp",
      isStale: false,
      lastSyncedAt: null,
      error: null,
    };
  }

  return {
    status: persisted === "stale" ? "stale" : "ready",
    label: persisted === "stale" ? "Stale" : "Synced",
    detail: null,
    isStale: persisted === "stale",
    lastSyncedAt,
    error: null,
  };
}

function ProjectStatusBadge({
  syncStatus,
  lastSyncedAt,
  createdAt,
  lastSyncError,
  now: nowProp,
  variant = "badge",
  className,
}: ProjectStatusBadgeProps) {
  const clockNow = useNow();
  const resolved = resolveStableStatus(
    { syncStatus, lastSyncedAt, createdAt, lastSyncError },
    nowProp ?? clockNow,
  );
  const tone = SYNC_STATUS_TONE_CLASSES[resolved.status];
  const isSyncing = resolved.status === "syncing";

  const tooltip =
    resolved.detail ??
    (resolved.lastSyncedAt ? resolved.lastSyncedAt.toLocaleString() : undefined);

  if (variant === "inline") {
    return (
      <span
        data-sync-status={resolved.status}
        title={tooltip}
        className={cn(
          "inline-flex items-center gap-1.5 font-mono text-xs tabular-nums",
          tone.text,
          className,
        )}
      >
        {isSyncing ? (
          <Loader2
            className="size-3 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <span
            className={cn("size-1.5 shrink-0 rounded-full", tone.dot)}
            aria-hidden="true"
          />
        )}
        <span>{resolved.label}</span>
      </span>
    );
  }

  return (
    <Badge
      variant="outline"
      data-sync-status={resolved.status}
      title={tooltip}
      className={cn(
        "gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums",
        tone.badge,
        className,
      )}
    >
      {isSyncing ? (
        <Loader2
          className="size-3 shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <span
          className={cn("size-1.5 shrink-0 rounded-full", tone.dot)}
          aria-hidden="true"
        />
      )}
      {resolved.label}
    </Badge>
  );
}

export { ProjectStatusBadge };
export default memo(ProjectStatusBadge);
