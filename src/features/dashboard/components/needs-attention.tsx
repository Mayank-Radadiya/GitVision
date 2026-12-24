"use client";

/**
 * "Needs attention" widget — strictly operational items:
 * 1. Failed indexing (Retry button)
 * 2. Outdated repos: lastSyncedAt > 30 days ago, OR never synced and older than 24h (Re-sync button)
 * 3. Low credits <= 20 (Claim button — synced with SidebarCredits via shared invalidation)
 *
 * Open GitHub issues/PRs are intentionally kept on project detail pages only.
 */

import { memo, useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/src/lib/trpc/client";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import {
  useCreditClaimStatus,
  useCredits,
  useUserProjects,
} from "@/features/dashboard/hooks/use-dashboard";
import {
  DEFAULT_CLAIM_AMOUNT,
  LOW_CREDITS_THRESHOLD,
} from "@/features/dashboard/constants/dashboard.constants";
import { resolveProjectSyncStatus } from "@/src/lib/project-status";

interface AttentionEntry {
  id: string;
  kind: "failed" | "outdated" | "credits";
  title: string;
  detail: string;
  href?: string;
  actionLabel: string;
  projectId?: string;
  disabled?: boolean;
}

function NeedsAttention() {
  const utils = trpc.useUtils();
  const {
    data: projects,
    isLoading: projectsLoading,
    isError: projectsError,
  } = useUserProjects();
  const {
    data: creditsData,
    isLoading: creditsLoading,
    isError: creditsError,
  } = useCredits();
  const { data: claimStatus } = useCreditClaimStatus();

  const [resyncingId, setResyncingId] = useState<string | null>(null);

  const resync = trpc.project.resync.useMutation({
    onSuccess: () => {
      toast.success("Re-sync queued. Status will update shortly.");
      void utils.project.getDashboardData.invalidate();
    },
    onError: (error) => {
      toast.error(error.message || "Couldn't start re-sync.");
    },
    onSettled: () => setResyncingId(null),
  });

  const claim = trpc.credits.claim.useMutation({
    onSuccess: ({ balance }) => {
      void utils.project.getCredits.invalidate();
      void utils.credits.getClaimStatus.invalidate();
      void utils.project.getDashboardData.invalidate();
      void utils.user.getCreditHistory.invalidate();
      toast.success(`Claimed! You now have ${balance} credits.`);
    },
    onError: (error) => {
      void utils.credits.getClaimStatus.invalidate();
      toast.error(error.message || "Couldn't claim credits.");
    },
  });

  const balance =
    typeof creditsData === "number"
      ? creditsData
      : typeof claimStatus?.balance === "number"
        ? claimStatus.balance
        : null;

  const entries = useMemo<AttentionEntry[]>(() => {
    const items: AttentionEntry[] = [];
    const now = Date.now();
    const list = projects ?? [];

    for (const p of list) {
      if (p.embeddingStatus === "failed") {
        items.push({
          id: `failed-${p.id}`,
          kind: "failed",
          title: `${p.projectName} indexing failed`,
          detail: p.embeddingError || "Retry indexing to enable code search and chat.",
          href: `/dashboard/user-project/${p.id}`,
          actionLabel: "Retry",
          projectId: p.id,
        });
        continue;
      }

      if (p.embeddingStatus === "processing" || p.embeddingStatus === "pending") {
        continue;
      }

      const resolved = resolveProjectSyncStatus({
        syncStatus: p.syncStatus,
        lastSyncedAt: p.lastSyncedAt,
        createdAt: p.createdAt,
        lastSyncError: p.lastSyncError,
        now: new Date(now),
      });

      if (resolved.status === "queued" || resolved.status === "syncing") {
        continue;
      }

      if (resolved.status === "failed") {
        items.push({
          id: `sync-failed-${p.id}`,
          kind: "failed",
          title: `${p.projectName} sync failed`,
          detail:
            resolved.detail ||
            "Re-sync to pull the latest commits and files from GitHub.",
          href: `/dashboard/user-project/${p.id}`,
          actionLabel: "Retry",
          projectId: p.id,
        });
        continue;
      }

      if (resolved.status === "stale") {
        const neverSynced = resolved.lastSyncedAt === null;
        items.push({
          id: neverSynced ? `never-synced-${p.id}` : `stale-${p.id}`,
          kind: "outdated",
          title: neverSynced
            ? `${p.projectName} has never synced`
            : `${p.projectName} is outdated`,
          detail: neverSynced
            ? "Re-sync to pull the latest commits and files from GitHub."
            : resolved.detail
              ? resolved.detail.endsWith(".")
                ? resolved.detail
                : `${resolved.detail}.`
              : "Snapshot may be out of date.",
          href: `/dashboard/user-project/${p.id}`,
          actionLabel: "Re-sync",
          projectId: p.id,
        });
      }
    }

    if (balance !== null && balance <= LOW_CREDITS_THRESHOLD) {
      const claimAmount = claimStatus?.claimAmount ?? DEFAULT_CLAIM_AMOUNT;
      const nextClaimAt = claimStatus?.nextClaimAt
        ? new Date(claimStatus.nextClaimAt)
        : null;
      const coolingDown =
        nextClaimAt !== null &&
        !Number.isNaN(nextClaimAt.getTime()) &&
        nextClaimAt.getTime() > now;

      items.push({
        id: "low-credits",
        kind: "credits",
        title: `Low credits (${balance} remaining)`,
        detail: coolingDown
          ? `Next free claim ${formatDistanceToNow(nextClaimAt, { addSuffix: true })}.`
          : `Claim +${claimAmount} credits now to keep asking questions.`,
        actionLabel: coolingDown ? "Claimed" : "Claim",
        disabled: coolingDown,
      });
    }

    return items;
  }, [projects, balance, claimStatus?.claimAmount, claimStatus?.nextClaimAt]);

  const isLoading = projectsLoading || creditsLoading;
  const isError = projectsError || creditsError;

  return (
    <section
      aria-labelledby="needs-attention-heading"
      className="border-border bg-card rounded-2xl border p-5 transition-colors duration-200 hover:border-blue-500/25"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle
            className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
            aria-hidden="true"
          />
          <h2
            id="needs-attention-heading"
            className="text-foreground truncate text-sm font-semibold tracking-tight"
          >
            Needs Attention
          </h2>
        </div>

        {!isLoading && entries.length > 0 && (
          <span className="bg-status-warn-bg text-status-warn shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
            {entries.length}
          </span>
        )}
      </div>

      {isLoading && (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      )}

      {!isLoading && isError && (
        <p className="text-muted-foreground text-xs leading-relaxed">
          Couldn&apos;t check repository and credit status right now.
        </p>
      )}

      {!isLoading && !isError && entries.length === 0 && (
        <p className="text-muted-foreground text-xs leading-snug">
          All clear — no open items
        </p>
      )}

      {!isLoading && !isError && entries.length > 0 && (
        <ul className="space-y-2">
          {entries.map((entry) => {
            const isFailed = entry.kind === "failed";
            const isCredits = entry.kind === "credits";
            const isBusy = isCredits
              ? claim.isPending
              : resyncingId === entry.projectId;

            return (
              <li
                key={entry.id}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5",
                  isFailed
                    ? "border-status-bad/30 bg-status-bad-bg"
                    : "border-status-warn/30 bg-status-warn-bg",
                )}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span aria-hidden="true" className="mt-0.5 shrink-0">
                    {isCredits ? (
                      <Zap className="text-status-warn h-4 w-4" />
                    ) : isFailed ? (
                      <AlertTriangle className="text-status-bad h-4 w-4" />
                    ) : (
                      <Clock className="text-status-warn h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    {entry.href ? (
                      <Link
                        href={entry.href}
                        title={entry.title}
                        className="text-foreground line-clamp-2 text-xs leading-snug font-semibold break-words hover:underline"
                      >
                        {entry.title}
                      </Link>
                    ) : (
                      <p
                        title={entry.title}
                        className="text-foreground line-clamp-2 text-xs leading-snug font-semibold break-words"
                      >
                        {entry.title}
                      </p>
                    )}
                    <p
                      title={entry.detail}
                      suppressHydrationWarning
                      className="text-muted-foreground mt-0.5 line-clamp-2 text-xs leading-snug break-words"
                    >
                      {entry.detail}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={entry.disabled || isBusy}
                  onClick={() => {
                    if (isCredits) {
                      claim.mutate();
                    } else if (entry.projectId) {
                      setResyncingId(entry.projectId);
                      resync.mutate({ projectId: entry.projectId });
                    }
                  }}
                  className="border-border bg-card text-foreground hover:border-foreground/25 hover:bg-secondary focus-visible:ring-ring inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBusy && !isCredits && (
                    <RefreshCw className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
                  )}
                  {isBusy && isCredits ? "Claiming…" : entry.actionLabel}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default memo(NeedsAttention);
