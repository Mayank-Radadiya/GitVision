"use client";

/**
 * Code Viewer — status bar (instrument strip).
 *
 * Shows:
 * - Active file language, lines, size
 * - Branch count & last synced time
 * - Raw stored-file count (`N files`) — MUST remain the single element in the
 *   tree matching `/^\d+ files?$/` for `e2e/ingestion.spec.ts`.
 */

import { memo, useEffect, useState } from "react";
import { GitBranch, Clock } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  formatBytes,
  formatCount,
  formatRelativeShort,
} from "@/shared/lib/format";
import {
  clampProgress,
  type ViewerStripPresentation,
} from "./file-stats";
import { languageLabel } from "./viewer-insights";
import type { IndexedFileSummary } from "./utils";

interface InstrumentStripProps {
  strip: ViewerStripPresentation;
  summary: IndexedFileSummary;
  language?: string | null;
  fileLines?: number | null;
  fileBytes?: number | null;
  totalBranches?: number | null;
  lastSyncedAt?: Date | string | null;
  progress?: number | null;
  status?: string | null;
  onShowRightPanel: () => void;
  className?: string;
}

function InstrumentStrip({
  strip,
  summary,
  language,
  fileLines,
  fileBytes,
  totalBranches,
  lastSyncedAt,
  progress = null,
  status = null,
  onShowRightPanel,
  className,
}: InstrumentStripProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const shownProgress = clampProgress(progress);
  const showProgressBar =
    shownProgress !== null &&
    shownProgress < 100 &&
    (status === null || status === "processing" || status === "pending");

  return (
    <footer
      aria-label="Status bar"
      className={cn(
        "border-border bg-card text-muted-foreground flex h-7 shrink-0 items-center gap-3 overflow-hidden border-t px-3 text-[11px] whitespace-nowrap",
        className,
      )}
    >
      {/* Active file metadata */}
      {language && (
        <span className="text-foreground shrink-0 font-medium">
          {languageLabel(language)}
        </span>
      )}
      {typeof fileLines === "number" && fileLines > 0 && (
        <span className="hidden shrink-0 font-mono tabular-nums sm:inline">
          {formatCount(fileLines)} lines
        </span>
      )}
      {typeof fileBytes === "number" && fileBytes > 0 && (
        <span className="hidden shrink-0 font-mono tabular-nums sm:inline">
          {formatBytes(fileBytes)}
        </span>
      )}

      {/* Repository-level metadata */}
      <span className="hidden shrink-0 items-center gap-1 font-mono tabular-nums md:inline-flex">
        <GitBranch className="h-3 w-3" aria-hidden="true" />
        {formatCount(totalBranches ?? 0)}
      </span>
      {lastSyncedAt && (
        <span
          className="hidden shrink-0 items-center gap-1 font-mono tabular-nums lg:inline-flex"
          title={
            mounted
              ? `Last synced ${new Date(lastSyncedAt).toLocaleString()}`
              : "Last synced"
          }
        >
          <Clock className="h-3 w-3" aria-hidden="true" />
          {mounted ? formatRelativeShort(new Date(lastSyncedAt)) : "Synced"}
        </span>
      )}

      {/* Indexing progress bar when active */}
      {showProgressBar && (
        <span className="hidden items-center gap-1.5 sm:inline-flex">
          <span
            role="progressbar"
            aria-label="Indexing progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shownProgress}
            className="bg-muted h-1.5 w-16 overflow-hidden rounded-full"
          >
            <span
              className="bg-[var(--primary)] block h-full transition-[width] duration-200"
              style={{ width: `${shownProgress}%` }}
            />
          </span>
          <span className="font-mono tabular-nums">{shownProgress}%</span>
        </span>
      )}

      {/* Right side: exact pinned `N files` caption + searchable summary */}
      <div className="ms-auto flex shrink-0 items-center gap-3">
        <span className="hidden text-[11px] sm:inline">
          {summary.indexed}/{summary.stored} searchable
        </span>
        {/* E2E contract: exactly one visible element matching /^\d+ files?$/ */}
        <span className="text-foreground shrink-0 font-mono font-medium tabular-nums">
          {strip.storedCaption}
        </span>
        <button
          type="button"
          onClick={onShowRightPanel}
          className="hover:text-foreground hidden cursor-pointer text-[11px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring md:inline"
        >
          Ask & Outline
        </button>
      </div>
    </footer>
  );
}

export default memo(InstrumentStrip);
