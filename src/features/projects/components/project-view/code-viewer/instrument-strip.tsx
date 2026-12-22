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

import { memo } from "react";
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
  onShowRightPanel: () => void;
  className?: string;
}

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: "TypeScript",
  tsx: "TypeScript React",
  javascript: "JavaScript",
  jsx: "JavaScript React",
  json: "JSON",
  css: "CSS",
  scss: "SCSS",
  html: "HTML",
  xml: "XML",
  svg: "SVG",
  sql: "SQL",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  markdown: "Markdown",
  mdx: "MDX",
  python: "Python",
  go: "Go",
  rust: "Rust",
  java: "Java",
  kotlin: "Kotlin",
  swift: "Swift",
  ruby: "Ruby",
  bash: "Shell",
  graphql: "GraphQL",
  prisma: "Prisma",
  dockerfile: "Dockerfile",
  text: "Plain text",
};

function formatLanguageLabel(language: string): string {
  const key = language.toLowerCase();
  return LANGUAGE_LABELS[key] ?? language;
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
  onShowRightPanel,
  className,
}: InstrumentStripProps) {
  const shownProgress = clampProgress(progress);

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
          {formatLanguageLabel(language)}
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
          title={`Last synced ${new Date(lastSyncedAt).toLocaleString()}`}
        >
          <Clock className="h-3 w-3" aria-hidden="true" />
          {formatRelativeShort(new Date(lastSyncedAt))}
        </span>
      )}

      {/* Indexing progress bar when active */}
      {shownProgress !== null && shownProgress < 100 && (
        <span className="hidden items-center gap-1.5 sm:inline-flex">
          <span className="bg-muted h-1.5 w-16 overflow-hidden rounded-full">
            <span
              className="bg-foreground/75 block h-full transition-[width] duration-200"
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
