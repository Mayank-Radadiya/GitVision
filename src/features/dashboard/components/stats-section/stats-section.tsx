"use client";

/**
 * Signature 4 glowing stat cards matching the GitVision obsidian aesthetic.
 *
 * - Projects: Blue (#3b82f6 / #60a5fa)
 * - Files:    Cyan (#06b6d4 / #22d3ee)
 * - Commits:  Amber (#f59e0b / #fbbf24)
 * - Ready:    Emerald (#10b981 / #34d399) — credits live in sidebar only
 *
 * First-load count-up is guarded by `hasAnimatedRef` and skipped under
 * `prefers-reduced-motion: reduce`.
 */

import { memo, useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import {
  CheckCircle2,
  FileCode2,
  FolderGit2,
  GitCommitHorizontal,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Skeleton } from "@/shared/components/ui/skeleton";
import type { DashboardStats } from "@/features/dashboard/types/dashboard.types";

interface StatsSectionProps {
  stats: DashboardStats | undefined;
  readyCount?: number;
  indexedFilesCount?: number;
  isLoading?: boolean;
  isError?: boolean;
}

type AccentTone = "blue" | "cyan" | "amber" | "emerald";

interface ToneStyles {
  badge: string;
  glow: string;
  hoverBorder: string;
  mobileIcon: string;
}

const TONE_STYLES: Record<AccentTone, ToneStyles> = {
  blue: {
    badge:
      "bg-blue-600 text-white shadow-[0_6px_20px_-4px_rgb(59_130_246_/_0.55)] dark:bg-blue-600 dark:shadow-[0_6px_22px_-3px_rgb(59_130_246_/_0.65)]",
    glow: "bg-[radial-gradient(circle_at_88%_42%,rgb(59_130_246_/_0.14),transparent_65%)] dark:bg-[radial-gradient(circle_at_86%_40%,rgb(59_130_246_/_0.26),transparent_66%)]",
    hoverBorder: "hover:border-blue-500/35 dark:hover:border-blue-400/35",
    mobileIcon: "text-blue-600 dark:text-blue-400",
  },
  cyan: {
    badge:
      "bg-cyan-600 text-white shadow-[0_6px_20px_-4px_rgb(6_182_212_/_0.5)] dark:bg-cyan-600 dark:shadow-[0_6px_22px_-3px_rgb(6_182_212_/_0.62)]",
    glow: "bg-[radial-gradient(circle_at_88%_42%,rgb(6_182_212_/_0.14),transparent_65%)] dark:bg-[radial-gradient(circle_at_86%_40%,rgb(6_182_212_/_0.24),transparent_66%)]",
    hoverBorder: "hover:border-cyan-500/35 dark:hover:border-cyan-400/35",
    mobileIcon: "text-cyan-700 dark:text-cyan-400",
  },
  amber: {
    badge:
      "bg-amber-600 text-white shadow-[0_6px_20px_-4px_rgb(245_158_11_/_0.5)] dark:bg-amber-600 dark:shadow-[0_6px_22px_-3px_rgb(245_158_11_/_0.62)]",
    glow: "bg-[radial-gradient(circle_at_88%_42%,rgb(245_158_11_/_0.14),transparent_65%)] dark:bg-[radial-gradient(circle_at_86%_40%,rgb(245_158_11_/_0.24),transparent_66%)]",
    hoverBorder: "hover:border-amber-500/35 dark:hover:border-amber-400/35",
    mobileIcon: "text-amber-700 dark:text-amber-400",
  },
  emerald: {
    badge:
      "bg-emerald-600 text-white shadow-[0_6px_20px_-4px_rgb(16_185_129_/_0.5)] dark:bg-emerald-600 dark:shadow-[0_6px_22px_-3px_rgb(16_185_129_/_0.62)]",
    glow: "bg-[radial-gradient(circle_at_88%_42%,rgb(16_185_129_/_0.14),transparent_65%)] dark:bg-[radial-gradient(circle_at_86%_40%,rgb(16_185_129_/_0.24),transparent_66%)]",
    hoverBorder: "hover:border-emerald-500/35 dark:hover:border-emerald-400/35",
    mobileIcon: "text-emerald-700 dark:text-emerald-400",
  },
};

function SmoothNumber({ target }: { target: number }) {
  const reduced = useReducedMotion();
  const hasAnimatedRef = useRef(false);
  const prevTargetRef = useRef<number>(target);
  const [display, setDisplay] = useState<number>(() =>
    reduced || target === 0 ? target : 0,
  );

  useEffect(() => {
    if (reduced) {
      hasAnimatedRef.current = true;
      prevTargetRef.current = target;
      setDisplay(target);
      return;
    }

    const from = hasAnimatedRef.current ? prevTargetRef.current : 0;
    hasAnimatedRef.current = true;
    prevTargetRef.current = target;

    if (from === target) {
      setDisplay(target);
      return;
    }

    const ctrl = animate(from, target, {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setDisplay(Math.round(v)),
      onComplete: () => setDisplay(target),
    });
    return () => ctrl.stop();
  }, [target, reduced]);

  return <>{display.toLocaleString("en-US")}</>;
}

interface StatCardConfig {
  label: string;
  value: number | null;
  description: string;
  icon: LucideIcon;
  tone: AccentTone;
}

function StatsSection({
  stats,
  readyCount = 0,
  indexedFilesCount,
  isLoading = false,
  isError = false,
}: StatsSectionProps) {
  if (isLoading || (!stats && !isError)) {
    return (
      <div
        aria-label="Workspace metrics loading"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="border-border bg-card flex items-start justify-between gap-3 rounded-2xl border p-4 sm:p-5"
          >
            <div className="min-w-0 flex-1 space-y-2.5">
              <Skeleton className="h-3.5 w-16 rounded" />
              <Skeleton className="h-8 w-14 rounded" />
              <Skeleton className="h-3 w-24 max-w-full rounded" />
            </div>
            <Skeleton className="hidden h-10 w-10 shrink-0 rounded-xl sm:block" />
          </div>
        ))}
      </div>
    );
  }

  if (!stats && isError) {
    const placeholders: StatCardConfig[] = [
      { label: "Projects", value: null, description: "Tracked repos", icon: FolderGit2, tone: "blue" },
      { label: "Files", value: null, description: "Indexed files", icon: FileCode2, tone: "cyan" },
      { label: "Commits", value: null, description: "Analyzed", icon: GitCommitHorizontal, tone: "amber" },
      { label: "Ready", value: null, description: "Unavailable", icon: CheckCircle2, tone: "emerald" },
    ];
    return (
      <section
        aria-label="Workspace summary unavailable"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        {placeholders.map((item) => {
          const Icon = item.icon;
          const style = TONE_STYLES[item.tone];
          return (
            <div
              key={item.label}
              className="border-border bg-card relative overflow-hidden rounded-2xl border p-4 sm:p-5"
            >
              <div
                aria-hidden="true"
                className={cn("pointer-events-none absolute inset-0 opacity-60", style.glow)}
              />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium sm:text-sm">
                    <Icon className={cn("h-3.5 w-3.5 shrink-0 sm:hidden", style.mobileIcon)} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </p>
                  <p className="text-muted-foreground text-2xl leading-tight font-semibold tracking-tight tabular-nums sm:text-[28px]">
                    —
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    {item.description}
                  </p>
                </div>
                <div
                  className={cn(
                    "hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl opacity-50 sm:flex",
                    style.badge,
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
            </div>
          );
        })}
      </section>
    );
  }

  if (!stats) {
    return null;
  }

  const readyDescription =
    stats.totalProjects === 0
      ? "No repos yet"
      : readyCount >= stats.totalProjects
        ? "All ready"
        : `${readyCount} of ${stats.totalProjects} ready`;

  const items: StatCardConfig[] = [
    {
      label: "Projects",
      value: stats.totalProjects,
      description: "Tracked repos",
      icon: FolderGit2,
      tone: "blue",
    },
    {
      label: "Files",
      value:
        typeof indexedFilesCount === "number"
          ? indexedFilesCount
          : stats.totalFiles,
      description: "Indexed files",
      icon: FileCode2,
      tone: "cyan",
    },
    {
      label: "Commits",
      value: stats.totalCommits,
      description: "Analyzed",
      icon: GitCommitHorizontal,
      tone: "amber",
    },
    {
      label: "Ready",
      value: readyCount,
      description: readyDescription,
      icon: CheckCircle2,
      tone: "emerald",
    },
  ];

  return (
    <section
      aria-label="Workspace summary"
      className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const style = TONE_STYLES[item.tone];
        return (
          <div
            key={item.label}
            className={cn(
              "group border-border bg-card relative overflow-hidden rounded-2xl border p-4 transition-all duration-200 ease-out hover:-translate-y-0.5 motion-reduce:transform-none sm:p-5",
              style.hoverBorder,
            )}
          >
            {/* Ambient radial tint behind icon badge */}
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-0 opacity-85 transition-opacity duration-200 group-hover:opacity-100",
                style.glow,
              )}
            />

            <div className="relative flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium sm:text-sm">
                  <Icon
                    className={cn("h-3.5 w-3.5 shrink-0 sm:hidden", style.mobileIcon)}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </p>
                <p className="text-foreground text-2xl leading-tight font-bold tracking-tight tabular-nums sm:text-[28px]">
                  <SmoothNumber target={item.value ?? 0} />
                </p>
                <p className="text-muted-foreground truncate text-xs leading-snug">
                  {item.description}
                </p>
              </div>

              <div
                className={cn(
                  "hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 motion-reduce:transform-none sm:flex",
                  style.badge,
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

export default memo(StatsSection);
