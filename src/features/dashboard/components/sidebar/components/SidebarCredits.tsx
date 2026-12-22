/**
 * =============================================================================
 * SIDEBAR CREDITS COMPONENT
 * =============================================================================
 *
 * Compact AI credits readout with smooth progress bar and interactive claim trigger.
 *
 * @module Sidebar/components/SidebarCredits
 */

"use client";

import { Zap } from "lucide-react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import { cn } from "@/shared/lib/utils";
import { useCredits } from "@/features/dashboard/hooks/use-dashboard";
import { trpc } from "@/src/lib/trpc/client";
import { SidebarTooltip } from "./SidebarTooltip";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface SidebarCreditsProps {
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * AI Credits progress meter and daily claim trigger.
 * Threshold colors:
 * - > 20%: Primary blue (Healthy)
 * - 5% - 20%: Amber (Warning)
 * - <= 5%: Red (Critical)
 */
export function SidebarCredits({ isCollapsed }: SidebarCreditsProps) {
  // The sidebar renders on every page, so this asks for the balance alone
  // rather than dragging the whole dashboard payload along with it.
  const { data } = useCredits();

  // Default parsing logic handling missing/loading state gracefully.
  const credits = data ?? 0;

  // The 24-hour claim top-up. These mirror CLAIM_AMOUNT and DAILY_CREDIT_GRANT in
  // `src/lib/credits.ts` and cannot be imported from it: that module pulls
  // `@/db` and therefore the neon driver into the browser bundle.
  const CLAIM_AMOUNT = 50;
  const DAILY_GRANT = 5;

  const utils = trpc.useUtils();
  const claim = trpc.credits.claim.useMutation({
    onSuccess: ({ balance }) => {
      utils.project.getCredits.invalidate();
      utils.user.getCreditHistory.invalidate();
      toast.success(`Claimed! You now have ${balance} credits.`, {
        icon: <Zap className="h-4 w-4 text-amber-500" />,
      });
    },
    onError: (error) => {
      toast.error(
        error.message || "Couldn't claim credits. Please try again.",
        { icon: <Zap className="h-4 w-4 text-rose-500" /> },
      );
    },
  });

  const MAX_FREE_CREDITS = 100;
  const percentage = Math.min((credits / MAX_FREE_CREDITS) * 100, 100);

  const isWarning = percentage <= 20 && percentage > 5;
  const isCritical = percentage <= 5;

  const barColorClass = isCritical
    ? "bg-red-500"
    : isWarning
      ? "bg-amber-500"
      : "bg-primary";

  const iconColorClass = isCritical
    ? "text-red-500"
    : isWarning
      ? "text-amber-500"
      : "text-primary";

  if (isCollapsed) {
    return (
      <div className="flex justify-center">
        <SidebarTooltip
          label={`${credits} / ${MAX_FREE_CREDITS} AI credits · Click to claim`}
          side="right"
        >
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: "spring", stiffness: 450, damping: 28 }}
            onClick={() => claim.mutate()}
            disabled={claim.isPending}
            aria-label={`${credits} AI credits remaining. Claim daily credits`}
            className={cn(
              "group focus-visible:ring-ring relative flex h-10 w-10 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50",
              "border-border/70 bg-foreground/[0.025] hover:border-border hover:bg-sidebar-accent",
              "dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-white/[0.16] dark:hover:bg-white/[0.07]",
            )}
          >
            <Zap
              className={cn(
                "h-4 w-4 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transform-none",
                iconColorClass,
              )}
              aria-hidden="true"
            />
            <span
              aria-hidden="true"
              className="bg-foreground/10 h-0.5 w-4.5 overflow-hidden rounded-full dark:bg-white/10"
            >
              <span
                className={cn(
                  "block h-full rounded-full transition-all duration-300",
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

  // Expanded View
  return (
    <motion.div
      whileHover={{ y: -1 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className={cn(
        "group rounded-xl border p-3.5 transition-colors duration-200",
        "border-border/70 bg-foreground/[0.02] hover:border-border hover:bg-foreground/[0.04]",
        "dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-white/[0.13] dark:hover:bg-white/[0.045]",
      )}
    >
      {/* Header Row: Label + Balance */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Zap
            className={cn(
              "h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transform-none",
              iconColorClass,
            )}
            aria-hidden="true"
          />
          <span className="text-muted-foreground group-hover:text-foreground text-[13px] font-medium transition-colors">
            AI Credits
          </span>
        </div>

        <div className="flex items-baseline gap-1 text-[13px] tabular-nums">
          <span className="text-foreground font-semibold">{credits}</span>
          <span className="text-muted-foreground/65 text-xs">
            / {MAX_FREE_CREDITS}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-label="AI credits remaining"
        aria-valuenow={credits}
        aria-valuemin={0}
        aria-valuemax={MAX_FREE_CREDITS}
        className="bg-foreground/[0.08] h-1.5 w-full overflow-hidden rounded-full dark:bg-white/[0.08]"
      >
        <motion.div
          className={cn("h-full rounded-full", barColorClass)}
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>

      {/* Renewal Info + Claim Action */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <p className="text-muted-foreground/80 text-xs leading-tight">
          +{CLAIM_AMOUNT} / 24h · {DAILY_GRANT}/day free
        </p>
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.95 }}
          transition={{ type: "spring", stiffness: 450, damping: 26 }}
          onClick={() => claim.mutate()}
          disabled={claim.isPending}
          className={cn(
            "focus-visible:ring-ring inline-flex h-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md border px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
            "border-primary/25 bg-primary/10 text-primary hover:border-primary/45 hover:bg-primary/20",
          )}
        >
          {claim.isPending ? "Claiming…" : "Claim"}
        </motion.button>
      </div>
    </motion.div>
  );
}
