"use client";

/**
 * Minimalist project row matching the GitVision obsidian aesthetic.
 *
 * - Colored square initial badge (deterministic muted palette)
 * - Single-DOM CSS grid: on mobile (<640px) non-ready status & progress bar
 *   wrap cleanly onto row 2 so the project title never crushes at 375px;
 *   on desktop (sm+) metadata / status pill swaps cleanly to quick actions
 *   on hover or keyboard focus-within with zero wasted right-edge whitespace.
 * - Quick actions: Code + Re-sync / Retry (NO Chat button)
 */

import { memo, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Code2, ExternalLink, RefreshCw } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { LanguageEntry } from "@/features/dashboard/types/dashboard.types";

interface ProjectCardProps {
  id: string;
  projectName: string;
  githubUrl: string;
  totalCommits: number;
  totalContributors: number;
  totalFiles?: number;
  languages?: LanguageEntry[] | null;
  embeddingStatus?: string;
  embeddingProgress?: number;
  indexedFileCount?: number;
  totalFileCount?: number;
  embeddingError?: string | null;
  lastSyncedAt?: Date | null;
  lastCommitDate?: Date | null;
  createdAt: Date;
  index: number;
  onResync?: (projectId: string) => void;
  isResyncing?: boolean;
}

const FALLBACK_LANG_COLOR = "#71717a";

const INITIAL_BADGE_PALETTE = [
  "bg-[#fff1f2] text-[#be123c] border-[#fecdd3] dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25",
  "bg-[#fffbeb] text-[#b45309] border-[#fde68a] dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/25",
  "bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe] dark:bg-blue-500/12 dark:text-blue-300 dark:border-blue-500/25",
  "bg-[#f5f3ff] text-[#6d28d9] border-[#ddd6fe] dark:bg-violet-500/12 dark:text-violet-300 dark:border-violet-500/25",
  "bg-[#ecfdf5] text-[#047857] border-[#a7f3d0] dark:bg-emerald-500/12 dark:text-emerald-300 dark:border-emerald-500/25",
  "bg-[#ecfeff] text-[#0e7490] border-[#a5f3fc] dark:bg-cyan-500/12 dark:text-cyan-300 dark:border-cyan-500/25",
] as const;

function getBadgeTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return INITIAL_BADGE_PALETTE[hash % INITIAL_BADGE_PALETTE.length]!;
}

function getNonReadyStatus(status: string) {
  switch (status) {
    case "partial":
      return {
        label: "Partial",
        title: "Partially indexed — some files could not be embedded",
        className: "bg-status-warn-bg text-status-warn",
        dotClass: "bg-status-warn",
      };
    case "processing":
      return {
        label: "Indexing",
        title: "Embedding source files in the background",
        className: "bg-status-warn-bg text-status-warn",
        dotClass: "bg-status-warn animate-pulse",
      };
    case "pending":
      return {
        label: "Queued",
        title: "Waiting to start indexing",
        className: "bg-secondary text-muted-foreground",
        dotClass: "bg-muted-foreground",
      };
    case "failed":
      return {
        label: "Failed",
        title: "Indexing failed — retry to restore code search",
        className: "bg-status-bad-bg text-status-bad",
        dotClass: "bg-status-bad",
      };
    default:
      return null;
  }
}

function ProjectCard({
  id,
  projectName,
  githubUrl,
  totalCommits,
  totalFiles = 0,
  languages,
  embeddingStatus = "completed",
  embeddingProgress = 0,
  indexedFileCount = 0,
  totalFileCount = 0,
  embeddingError,
  onResync,
  isResyncing = false,
}: ProjectCardProps) {
  const repoPath = useMemo(() => {
    try {
      const url = new URL(githubUrl);
      return url.pathname.slice(1).replace(/\.git$/i, "");
    } catch {
      return githubUrl;
    }
  }, [githubUrl]);

  const primaryLanguage = languages?.[0] ?? null;
  const nonReadyStatus = getNonReadyStatus(embeddingStatus);
  const isIndexing = embeddingStatus === "processing";
  const clampedProgress = Math.max(0, Math.min(100, Math.round(embeddingProgress)));

  const displayFiles =
    totalFileCount > 0
      ? indexedFileCount > 0 && isIndexing
        ? indexedFileCount
        : totalFileCount
      : totalFiles;
  const filesLabel = `${displayFiles.toLocaleString("en-US")} ${displayFiles === 1 ? "file" : "files"}`;
  const commitsLabel = `${totalCommits.toLocaleString("en-US")} ${totalCommits === 1 ? "commit" : "commits"}`;

  const initial = projectName.trim().charAt(0).toUpperCase() || "P";
  const badgeTone = useMemo(() => getBadgeTone(projectName || id), [projectName, id]);

  return (
    <article className="group border-border bg-card relative rounded-2xl border px-4 py-3.5 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-blue-500/35 hover:shadow-[0_6px_24px_-12px_rgb(59_130_246_/_0.25)] motion-reduce:transform-none sm:px-5 sm:py-4">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2">
        {/* Col 1: Colored initial square */}
        <div
          aria-hidden="true"
          className={cn(
            "col-start-1 row-start-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-sm font-semibold transition-transform duration-200 select-none group-hover:scale-105 motion-reduce:transform-none",
            badgeTone,
          )}
        >
          {initial}
        </div>

        {/* Col 2: Name + compact owner/repo link */}
        <div className="col-start-2 row-start-1 min-w-0">
          <h3 className="text-foreground truncate text-sm leading-snug font-semibold tracking-tight sm:text-[15px]">
            <Link
              href={`/dashboard/user-project/${id}`}
              title={projectName}
              className="focus-visible:after:ring-ring after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset"
            >
              {projectName}
            </Link>
          </h3>

          <a
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={repoPath}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring relative z-10 mt-0.5 inline-flex max-w-full items-center gap-1 rounded text-xs leading-snug transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
            aria-label={`View ${repoPath} on GitHub`}
          >
            <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
            <span className="truncate">{repoPath}</span>
          </a>

          {embeddingStatus === "failed" && embeddingError && (
            <p
              title={embeddingError}
              className="text-status-bad mt-1 line-clamp-1 text-xs leading-snug break-words"
            >
              {embeddingError}
            </p>
          )}
        </div>

        {/* Col 3: Quick actions (always visible on mobile; swaps cleanly on hover/focus on desktop) */}
        <div className="relative z-20 col-start-3 row-start-1 flex items-center justify-self-end gap-0.5 opacity-100 transition-opacity duration-150 sm:pointer-events-none sm:gap-1 sm:opacity-0 sm:group-focus-within:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100">
          <Link
            href={`/code-viewer/${id}`}
            title={`View code for ${projectName}`}
            aria-label={`View code for ${projectName}`}
            className="text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-ring inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
          >
            <Code2 className="h-4 w-4" aria-hidden="true" />
          </Link>

          {onResync && (
            <button
              type="button"
              onClick={() => onResync(id)}
              disabled={isResyncing || isIndexing}
              title={
                embeddingStatus === "failed"
                  ? `Retry indexing ${projectName}`
                  : `Re-sync ${projectName}`
              }
              aria-label={
                embeddingStatus === "failed"
                  ? `Retry indexing ${projectName}`
                  : `Re-sync ${projectName}`
              }
              className="text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-ring inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  (isResyncing || isIndexing) && "animate-spin",
                )}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {/* Single-DOM status pill (row 2 on mobile so title never crushes; col 3 row 1 on desktop, fades out on hover) */}
        {nonReadyStatus ? (
          <div className="relative z-10 col-span-2 col-start-2 row-start-2 flex items-center gap-2.5 transition-opacity duration-150 sm:pointer-events-none sm:col-start-3 sm:col-end-4 sm:row-start-1 sm:justify-self-end sm:group-focus-within:opacity-0 sm:group-hover:opacity-0">
            <span
              title={nonReadyStatus.title}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] leading-tight font-medium whitespace-nowrap",
                nonReadyStatus.className,
              )}
            >
              <span
                aria-hidden="true"
                className={cn("h-1.5 w-1.5 shrink-0 rounded-full", nonReadyStatus.dotClass)}
              />
              <span>{nonReadyStatus.label}</span>
              {isIndexing && clampedProgress > 0 && (
                <span className="tabular-nums">{clampedProgress}%</span>
              )}
            </span>
          </div>
        ) : (
          <div className="pointer-events-none relative z-10 col-start-3 row-start-1 hidden items-center gap-3 justify-self-end text-xs whitespace-nowrap transition-opacity duration-150 sm:flex sm:group-focus-within:opacity-0 sm:group-hover:opacity-0">
            {primaryLanguage && (
              <span className="text-muted-foreground inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      primaryLanguage.color || FALLBACK_LANG_COLOR,
                  }}
                />
                <span>{primaryLanguage.name}</span>
              </span>
            )}
            <span className="text-muted-foreground tabular-nums">
              {filesLabel}
            </span>
            <span className="text-muted-foreground hidden tabular-nums md:inline">
              {commitsLabel}
            </span>
          </div>
        )}

        {/* Single-DOM animated indexing progress bar */}
        {isIndexing && (
          <div className="col-span-2 col-start-2 row-start-3 sm:col-start-2 sm:col-end-3 sm:row-start-2">
            <div
              role="progressbar"
              aria-label={`Indexing progress for ${projectName}`}
              aria-valuenow={clampedProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="bg-secondary h-1 w-full max-w-xs overflow-hidden rounded-full"
            >
              <motion.div
                className="h-full rounded-full bg-amber-500"
                initial={false}
                animate={{ width: `${Math.max(clampedProgress, 6)}%` }}
                transition={{ duration: 0.22, ease: "easeOut" }}
              />
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export default memo(ProjectCard);
