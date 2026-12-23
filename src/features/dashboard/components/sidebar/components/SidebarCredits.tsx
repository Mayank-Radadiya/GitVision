/**
 * =============================================================================
 * SIDEBAR CREDITS COMPONENT
 * =============================================================================
 *
 * Compact AI credits readout with smooth progress bar, plain-English claim rule,
 * next claim timing, and interactive claim trigger.
 *
 * @module Sidebar/components/SidebarCredits
 */

"use client";

import { useMemo } from "react";
import { formatDistanceToNow } from "date-fns";
import { Zap } from "lucide-react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import { cn } from "@/shared/lib/utils";
import {
  useCredits,
  useCreditClaimStatus,
} from "@/features/dashboard/hooks/use-dashboard";
import { trpc } from "@/src/lib/trpc/client";
import { SidebarTooltip } from "./SidebarTooltip";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface SidebarCreditsProps {
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
}

const DEFAULT_MAX_CREDITS = 100;
const DEFAULT_CLAIM_AMOUNT = 50;
const DEFAULT_DAILY_GRANT = 5;

function formatNextClaim(nextClaimAt: Date | string | null | undefined): string | null {
  if (!nextClaimAt) return null;
  const date = nextClaimAt instanceof Date ? nextClaimAt : new Date(nextClaimAt);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return null;
  return `Next claim ${formatDistanceToNow(date, { addSuffix: true })}`;
}

function formatCompactNextClaim(
  nextClaimAt: Date | string | null | undefined,
): string | null {
  if (!nextClaimAt) return null;
  const date = nextClaimAt instanceof Date ? nextClaimAt : new Date(nextClaimAt);
  const diffMs = date.getTime() - Date.now();
  if (Number.isNaN(date.getTime()) || diffMs <= 0) return null;
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 1) return "Next in <1m";
  if (diffMinutes < 60) return `Next in ${diffMinutes}m`;
  const diffHours = Math.ceil(diffMinutes / 60);
  if (diffHours < 48) return `Next in ${diffHours}h`;
  return `Next in ${Math.ceil(diffHours / 24)}d`;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * AI Credits progress meter and daily claim trigger.
 * Status colors are used strictly for warning (amber) and critical (red) states.
 */
export function SidebarCredits({ isCollapsed }: SidebarCreditsProps) {
  // Always read the lightweight single-column balance query so pages outside
  // the dashboard never pull `getDashboardData`.
  const { data: balanceData } = useCredits();
  const { data: claimStatus } = useCreditClaimStatus();

  const credits =
    typeof balanceData === "number"
      ? balanceData
      : typeof claimStatus?.balance === "number"
        ? claimStatus.balance
        : 0;

  const maxCredits =
    typeof claimStatus?.maxCredits === "number"
      ? claimStatus.maxCredits
      : DEFAULT_MAX_CREDITS;
  const claimAmount =
    typeof claimStatus?.claimAmount === "number"
      ? claimStatus.claimAmount
      : DEFAULT_CLAIM_AMOUNT;
  const dailyGrant =
    typeof claimStatus?.dailyGrant === "number"
      ? claimStatus.dailyGrant
      : DEFAULT_DAILY_GRANT;

  const nextClaimLabel = useMemo(
    () => formatNextClaim(claimStatus?.nextClaimAt),
    [claimStatus?.nextClaimAt],
  );
  const compactNextClaimLabel = useMemo(
    () => formatCompactNextClaim(claimStatus?.nextClaimAt),
    [claimStatus?.nextClaimAt],
  );

  const isCoolingDown = nextClaimLabel !== null;
  const isFull = credits >= maxCredits;
  const canClaim =
    !isFull &&
    !isCoolingDown &&
    (typeof claimStatus?.canClaim === "boolean" ? claimStatus.canClaim : true);

  const utils = trpc.useUtils();
  const claim = trpc.credits.claim.useMutation({
    onSuccess: ({ balance }) => {
      void utils.project.getCredits.invalidate();
      void utils.credits?.getClaimStatus?.invalidate();
      void utils.project?.getDashboardData?.invalidate();
      void utils.user.getCreditHistory.invalidate();
      toast.success(`Claimed! You now have ${balance} credits.`, {
        icon: <Zap className="h-4 w-4 text-status-warn" />,
      });
    },
    onError: (error) => {
      void utils.credits?.getClaimStatus?.invalidate();
      toast.error(
        error.message || "Couldn't claim credits. Please try again.",
        { icon: <Zap className="h-4 w-4 text-status-bad" /> },
      );
    },
  });

  const percentage =
    maxCredits > 0 ? Math.min(Math.max((credits / maxCredits) * 100, 0), 100) : 0;
  const isWarning = percentage <= 20 && percentage > 5;
  const isCritical = percentage <= 5;

  const barColorClass = isCritical
    ? "bg-status-bad"
    : isWarning
      ? "bg-status-warn"
      : "bg-blue-600 dark:bg-blue-500";

  const iconColorClass = isCritical
    ? "text-status-bad"
    : isWarning
      ? "text-status-warn"
      : "text-blue-600 dark:text-blue-400";

  const statusLine = isFull
    ? "Balance is full"
    : isCoolingDown
      ? (compactNextClaimLabel ?? nextClaimLabel)
      : `+${claimAmount} / 24h · ${dailyGrant}/day free`;

  const statusTitle = isFull
    ? "Balance is full"
    : isCoolingDown
      ? nextClaimLabel
      : statusLine;

  const tooltipLabel = isCoolingDown
    ? `${credits} / ${maxCredits} AI credits — ${nextClaimLabel}`
    : isFull
      ? `${credits} / ${maxCredits} AI credits — Balance full`
      : `${credits} / ${maxCredits} AI credits — Click to claim +${claimAmount}`;

  if (isCollapsed) {
    return (
      <div className="flex justify-center">
        <SidebarTooltip label={tooltipLabel} side="right">
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.95 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onClick={() => claim.mutate()}
            disabled={claim.isPending || isCoolingDown || isFull}
            aria-label={`${credits} AI credits remaining. Claim daily credits`}
            className={cn(
              "group focus-visible:ring-ring relative flex h-10 w-10 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60",
              "border-sidebar-border bg-secondary/50 hover:bg-sidebar-accent",
            )}
          >
            <Zap
              className={cn(
                "h-4 w-4 transition-transform duration-150 group-hover:scale-105 motion-reduce:transform-none",
                iconColorClass,
              )}
              aria-hidden="true"
            />
            <span
              aria-hidden="true"
              className="bg-muted h-0.5 w-4.5 overflow-hidden rounded-full"
            >
              <span
                className={cn(
                  "block h-full rounded-full transition-[width] duration-200 ease-out",
                  barColorClass,
                )}
                style={{ width: `${percentage}%` }}
              />
            </span>
          </motion.button>
        </SidebarTooltip>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "border-sidebar-border bg-card/80 rounded-xl border p-3 transition-colors duration-150",
      )}
    >
      {/* Header Row: Label + Balance */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap
            className={cn("h-3.5 w-3.5 shrink-0", iconColorClass)}
            aria-hidden="true"
          />
          <span className="text-foreground text-xs font-medium">
            AI Credits
          </span>
        </div>

        <div className="flex items-baseline gap-1 text-xs tabular-nums">
          <span className="text-foreground font-semibold">{credits}</span>
          <span className="text-muted-foreground">/ {maxCredits}</span>
        </div>
      </div>

      {/* Progress Bar — no mount-from-zero replay; smooth 200ms update */}
      <div
        role="progressbar"
        aria-label="AI credits remaining"
        aria-valuenow={credits}
        aria-valuemin={0}
        aria-valuemax={maxCredits}
        className="bg-secondary h-1.5 w-full overflow-hidden rounded-full"
      >
        <motion.div
          className={cn("h-full rounded-full", barColorClass)}
          initial={false}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        />
      </div>

      {/* Compact single-row rule + blue Claim button matching the screenshot */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <p
          suppressHydrationWarning
          title={statusTitle}
          className="text-muted-foreground min-w-0 truncate text-[11px] leading-snug"
        >
          {statusLine}
        </p>
        <button
          type="button"
          onClick={() => claim.mutate()}
          disabled={claim.isPending || !canClaim}
          className={cn(
            "focus-visible:ring-ring inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-55",
            canClaim
              ? "bg-primary text-primary-foreground shadow-[0_1px_10px_-2px_rgb(37_99_235_/_0.45)] hover:bg-[#1d4ed8]"
              : "bg-secondary text-muted-foreground",
          )}
        >
          {claim.isPending
            ? "Claiming…"
            : isFull
              ? "Full"
              : isCoolingDown
                ? "Claimed"
                : "Claim"}
        </button>
      </div>
    </div>
  );
}
