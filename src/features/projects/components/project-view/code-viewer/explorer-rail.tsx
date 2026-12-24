"use client";

/**
 * Code Viewer — explorer rail.
 *
 * Uses `useDeferredValue` on the search query so typing stays responsive on
 * large repositories, provides a clear `×` button and expand/collapse-all
 * toggle, and preserves the exact filter chip vocabulary tests depend on.
 */

import { memo, useDeferredValue, useRef, useState, type RefObject } from "react";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  PanelLeftClose,
  Search,
  X,
} from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
import FileTree from "./file-tree";
import { indexDotTone, indexStateLabel } from "./index-dot";
import type { TreeNode } from "./utils";

export type ViewerIndexFilter = "all" | "searchable" | "not-indexed";

interface ExplorerRailProps {
  query: string;
  onQueryChange: (value: string) => void;
  filter: ViewerIndexFilter;
  onFilterChange: (filter: ViewerIndexFilter) => void;
  counts: { all: number; searchable: number; notIndexed: number };
  /** Matches for the current query/filter; empty means "no match", not "no data". */
  tree: TreeNode[];
  visibleCount: number;
  totalCount: number;
  selectedPath: string;
  onSelectFile: (path: string) => void;
  onClose: () => void;
  onOpenPalette: () => void;
  /** Project embedding status, threaded into the tree for dot titles. */
  indexStatus: string;
  /**
   * Target for the `/` shortcut. Held by the viewer rather than by this
   * component because the binding is a viewer contract, not a rail concern.
   */
  searchRef?: RefObject<HTMLInputElement | null>;
}

const FILTER_CHIPS: { id: ViewerIndexFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "searchable", label: "Searchable" },
  { id: "not-indexed", label: "Not indexed" },
];

function ExplorerRail({
  query,
  onQueryChange,
  filter,
  onFilterChange,
  counts,
  tree,
  visibleCount,
  totalCount,
  selectedPath,
  onSelectFile,
  onClose,
  onOpenPalette,
  indexStatus,
  searchRef,
}: ExplorerRailProps) {
  const deferredQuery = useDeferredValue(query);
  const [allExpanded, setAllExpanded] = useState(false);
  const [expandSignal, setExpandSignal] = useState<{
    action: "expand" | "collapse";
    id: number;
  } | null>(null);
  const signalCounterRef = useRef(0);

  const hasResult = visibleCount > 0;
  const chipCount = (id: ViewerIndexFilter): number =>
    counts[id === "not-indexed" ? "notIndexed" : id];

  const handleToggleExpandAll = () => {
    const nextAction = allExpanded ? "collapse" : "expand";
    signalCounterRef.current += 1;
    setAllExpanded(!allExpanded);
    setExpandSignal({ action: nextAction, id: signalCounterRef.current });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ─── Toolbar (aligned to 40px header baseline) ─────────────────── */}
      <div className="border-border flex h-10 shrink-0 items-center gap-1 border-b px-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide file explorer"
          title="Hide explorer (⌘B)"
          className={cn(
            "text-muted-foreground hover:text-foreground hover:bg-accent/50 cursor-pointer rounded-md p-1.5 transition-colors duration-150 outline-none",
            "focus-visible:ring-ring/70 focus-visible:ring-2 focus-visible:ring-inset",
          )}
        >
          <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleToggleExpandAll}
          aria-label={allExpanded ? "Collapse all folders" : "Expand all folders"}
          title={allExpanded ? "Collapse all folders" : "Expand all folders"}
          className={cn(
            "text-muted-foreground hover:text-foreground hover:bg-accent/50 cursor-pointer rounded-md p-1.5 transition-colors duration-150 outline-none",
            "focus-visible:ring-ring/70 focus-visible:ring-2 focus-visible:ring-inset",
          )}
        >
          {allExpanded ? (
            <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
        <span className="sr-only">File explorer</span>
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Quick open file (Cmd+P or Ctrl+P)"
          title="Quick open (⌘P / Ctrl+P)"
          className={cn(
            "text-muted-foreground hover:text-foreground hover:bg-accent/50 ms-auto flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-[11px] whitespace-nowrap transition-colors duration-150 outline-none",
            "focus-visible:ring-ring/70 focus-visible:ring-1 focus-visible:ring-inset",
          )}
        >
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Quick open</span>
          <kbd className="border-border bg-muted hidden rounded border px-1 py-px font-mono text-[10px] sm:inline">
            ⌘P
          </kbd>
        </button>
      </div>

      {/* ─── Filter ───────────────────────────────────────────────────── */}
      <div className="shrink-0 px-2 pt-2">
        <div className="relative">
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Filter by path…"
            aria-label="Filter files by path"
            className={cn("h-8 text-xs", query && "pr-7")}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear path filter"
              onClick={() => {
                onQueryChange("");
                searchRef?.current?.focus();
              }}
              className="text-muted-foreground hover:text-foreground hover:bg-accent absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
        <div
          role="group"
          aria-label="Filter files by index state"
          className="mt-2 flex flex-nowrap items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {FILTER_CHIPS.map((chip) => {
            const isActive = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onFilterChange(chip.id)}
                className={cn(
                  "flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] whitespace-nowrap transition-colors duration-150 outline-none",
                  "focus-visible:ring-ring/70 focus-visible:ring-1 focus-visible:ring-inset",
                  isActive
                    ? "border-[var(--cv-accent-border)] bg-[var(--cv-accent-soft)] text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent/40 border-transparent",
                )}
              >
                {chip.label}
                <span
                  className={cn(
                    "font-mono text-[10px] tabular-nums",
                    isActive ? "text-foreground/75" : "text-muted-foreground/70",
                  )}
                >
                  {chipCount(chip.id)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── Tree ─────────────────────────────────────────────────────── */}
      <div className="mt-2 min-h-0 flex-1 overflow-hidden px-1">
        {hasResult ? (
          <FileTree
            tree={tree}
            selectedPath={selectedPath}
            onSelect={onSelectFile}
            indexStatus={indexStatus}
            autoExpandAll={deferredQuery.trim().length > 0}
            expandSignal={expandSignal}
          />
        ) : (
          <div className="px-2 py-3">
            <p className="text-muted-foreground text-xs">
              {query
                ? `Nothing matches "${query}"`
                : filter === "searchable"
                  ? "No searchable files in this index."
                  : filter === "not-indexed"
                    ? "Every stored file is searchable."
                    : "No files stored for this project yet."}
            </p>
            <p className="text-muted-foreground/80 mt-1 text-[11px]">
              {query
                ? "Try a shorter fragment, or clear the filter."
                : "Files are stored during ingestion; large, binary, and dependency files are skipped."}
            </p>
          </div>
        )}
      </div>

      {/* ─── Footer: index dot legend + visible count ────────────────── */}
      <div className="border-border/60 text-muted-foreground shrink-0 space-y-1 border-t px-2.5 py-1.5 text-[10px]">
        <div
          aria-label="Index status legend"
          className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5"
        >
          <span className="inline-flex items-center gap-1">
            <span
              className={cn("size-1.5 shrink-0 rounded-full", indexDotTone("indexed"))}
              aria-hidden="true"
            />
            Indexed
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className={cn("size-1.5 shrink-0 rounded-full", indexDotTone("skipped"))}
              aria-hidden="true"
            />
            Skipped
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className={cn("size-1.5 shrink-0 rounded-full", indexDotTone("not-indexed"))}
              aria-hidden="true"
            />
            {indexStateLabel("not-indexed", indexStatus) ?? "Not indexed"}
          </span>
        </div>
        {visibleCount > 0 && (
          <div
            aria-label={`${visibleCount} of ${totalCount} files shown`}
            className="text-muted-foreground/75 font-mono tabular-nums"
          >
            {visibleCount === totalCount
              ? `${totalCount} shown`
              : `${visibleCount}/${totalCount} shown`}
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(ExplorerRail);
