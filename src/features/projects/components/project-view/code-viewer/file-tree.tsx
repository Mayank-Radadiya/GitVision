"use client";

/**
 * File Tree — Virtualized WAI-ARIA collapsible explorer tree.
 *
 * Features:
 * - Flat virtualization via `@tanstack/react-virtual` (handles huge repos smoothly)
 * - Auto-expands top-level folders, ancestors of `selectedPath`, and all folders while searching
 * - Single tab stop (roving tabindex) with Arrow/Home/End/Enter/Space + j/k/g/G navigation
 * - Restrained Lucide file icons (no colored boxes, no sparkles)
 */

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronRight,
  File as FileIcon,
  FileCode,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Settings,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { formatCount } from "@/shared/lib/format";
import { describeFileIndex } from "@/src/lib/file-index-state";
import IndexDot from "./index-dot";
import type { TreeNode } from "./utils";

interface FileTreeProps {
  tree: TreeNode[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
  /** Project embedding status — feeds the per-row index tooltips. */
  indexStatus?: string;
  /** Expand all directories (e.g., while a search filter is active). */
  autoExpandAll?: boolean;
  /** Monotonic trigger to expand or collapse all directories from the rail. */
  expandSignal?: { action: "expand" | "collapse"; id: number } | null;
}

interface FlatRow {
  node: TreeNode;
  depth: number;
  parentPath: string | null;
  isOpen: boolean;
  setSize: number;
  posInSet: number;
}

const ROW_HEIGHT = 28;
const OVERSCAN = 24;
const VIRTUALIZE_THRESHOLD = 100;

/** Shared by every row: the treeitem div is focusable, not its inner button. */
const ROW_CLASS =
  "outline-none focus-visible:ring-ring/70 rounded-md focus-visible:ring-2 focus-visible:ring-inset";

function getFileIcon(node: TreeNode) {
  if (node.type === "directory") return null;

  const lang = (node.language || "").toLowerCase();
  const lowerName = node.name.toLowerCase();
  const iconClass = "h-3.5 w-3.5 shrink-0";

  if (
    lowerName.endsWith(".config.js") ||
    lowerName.endsWith(".config.ts") ||
    lowerName.endsWith(".config.mjs") ||
    lowerName.startsWith(".") ||
    lang === "yaml" ||
    lang === "toml"
  ) {
    return (
      <Settings
        aria-hidden="true"
        className={cn(iconClass, "text-muted-foreground")}
      />
    );
  }

  switch (lang) {
    case "typescript":
    case "tsx":
    case "javascript":
    case "jsx":
    case "python":
    case "rust":
    case "go":
    case "java":
    case "solidity":
    case "css":
    case "scss":
    case "html":
    case "xml":
    case "sql":
      return (
        <FileCode
          aria-hidden="true"
          className={cn(iconClass, "text-muted-foreground")}
        />
      );
    case "json":
      return (
        <FileJson
          aria-hidden="true"
          className={cn(iconClass, "text-muted-foreground")}
        />
      );
    case "markdown":
    case "mdx":
    case "text":
      return (
        <FileText
          aria-hidden="true"
          className={cn(iconClass, "text-muted-foreground")}
        />
      );
    default:
      return (
        <FileIcon
          aria-hidden="true"
          className={cn(iconClass, "text-muted-foreground")}
        />
      );
  }
}

function directoryIndexTitle(
  state: TreeNode["indexState"],
): string | undefined {
  switch (state) {
    case "indexed":
      return "Every file in this folder is searchable";
    case "skipped":
      return "Files in this folder were skipped by the index run";
    case "not-indexed":
      return "Files in this folder are not indexed";
    default:
      return undefined;
  }
}

function collectInitialOpen(
  nodes: TreeNode[],
  selectedPath: string | null,
  depth = 0,
  out = new Set<string>(),
): Set<string> {
  for (const node of nodes) {
    if (node.type !== "directory") continue;
    if (depth < 1 || selectedPath?.startsWith(node.path + "/") === true) {
      out.add(node.path);
    }
    if (node.children.length > 0) {
      collectInitialOpen(node.children, selectedPath, depth + 1, out);
    }
  }
  return out;
}

function ancestorPathsOf(path: string | null): string[] {
  if (!path) return [];
  const hasLeading = path.startsWith("/");
  const clean = hasLeading ? path.slice(1) : path;
  const parts = clean.split("/").filter(Boolean);
  const ancestors: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const joined = parts.slice(0, i + 1).join("/");
    ancestors.push(hasLeading ? `/${joined}` : joined);
  }
  return ancestors;
}

function collectAllDirs(
  nodes: TreeNode[],
  out = new Set<string>(),
): Set<string> {
  for (const node of nodes) {
    if (node.type !== "directory") continue;
    out.add(node.path);
    if (node.children.length > 0) {
      collectAllDirs(node.children, out);
    }
  }
  return out;
}

function FileTree({
  tree,
  selectedPath,
  onSelect,
  indexStatus = "pending",
  autoExpandAll = false,
  expandSignal = null,
}: FileTreeProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastSignalId = useRef<number>(0);
  const [openDirs, setOpenDirs] = useState<Set<string>>(() =>
    collectInitialOpen(tree, selectedPath),
  );
  const [activePath, setActivePath] = useState<string | null>(null);

  // Honor explicit expand-all / collapse-all triggers from the rail toolbar.
  useEffect(() => {
    if (!expandSignal || expandSignal.id === lastSignalId.current) return;
    lastSignalId.current = expandSignal.id;
    if (expandSignal.action === "expand") {
      setOpenDirs(collectAllDirs(tree));
    } else {
      setOpenDirs(new Set());
    }
  }, [expandSignal, tree]);

  // Ensure ancestors of a newly selected/deep-linked file expand so its row is visible.
  useEffect(() => {
    const ancestors = ancestorPathsOf(selectedPath);
    if (ancestors.length === 0) return;
    setOpenDirs((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const dir of ancestors) {
        if (!next.has(dir)) {
          next.add(dir);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [selectedPath]);

  const flattenedRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    const walk = (
      nodes: TreeNode[],
      depth: number,
      parentPath: string | null,
    ) => {
      const setSize = nodes.length;
      nodes.forEach((node, index) => {
        const isDir = node.type === "directory";
        const isOpen = isDir && (autoExpandAll || openDirs.has(node.path));
        rows.push({
          node,
          depth,
          parentPath,
          isOpen,
          setSize,
          posInSet: index + 1,
        });
        if (isOpen && node.children.length > 0) {
          walk(node.children, depth + 1, node.path);
        }
      });
    };
    walk(tree, 0, null);
    return rows;
  }, [autoExpandAll, openDirs, tree]);

  // Cache path -> row index for O(1) keyboard navigation and scroll lookup.
  const pathIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    flattenedRows.forEach((r, idx) => map.set(r.node.path, idx));
    return map;
  }, [flattenedRows]);

  const tabStop =
    (activePath && pathIndexMap.has(activePath) ? activePath : null) ??
    (selectedPath && pathIndexMap.has(selectedPath) ? selectedPath : null) ??
    flattenedRows[0]?.node.path ??
    null;

  const shouldVirtualize = flattenedRows.length > VIRTUALIZE_THRESHOLD;

  const virtualizer = useVirtualizer({
    count: flattenedRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    // Ensures initial visible rows mount even in jsdom (0px layout height).
    initialRect: { width: 280, height: 600 },
    enabled: shouldVirtualize,
  });

  // Scroll the selected file into view when changed externally (e.g. citation / Cmd+P).
  useEffect(() => {
    if (!selectedPath) return;
    const idx = pathIndexMap.get(selectedPath);
    if (idx === undefined) return;
    if (shouldVirtualize) {
      virtualizer.scrollToIndex(idx, { align: "auto" });
    } else {
      const selector = `[role="treeitem"][data-path="${selectedPath.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`;
      scrollRef.current?.querySelector<HTMLElement>(selector)?.scrollIntoView?.({
        block: "nearest",
      });
    }
  }, [pathIndexMap, selectedPath, shouldVirtualize, virtualizer]);

  const toggleDirectory = useCallback((path: string) => {
    setActivePath(path);
    setOpenDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const focusLogicalIndex = useCallback(
    (index: number) => {
      const clamped = Math.min(Math.max(index, 0), flattenedRows.length - 1);
      const targetRow = flattenedRows[clamped];
      if (!targetRow) return;
      const targetPath = targetRow.node.path;
      setActivePath(targetPath);

      const selector = `[role="treeitem"][data-path="${targetPath.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`;
      const existing = scrollRef.current?.querySelector<HTMLElement>(selector);
      if (existing) {
        existing.focus();
      } else if (shouldVirtualize) {
        virtualizer.scrollToIndex(clamped, { align: "auto" });
        requestAnimationFrame(() => {
          scrollRef.current?.querySelector<HTMLElement>(selector)?.focus();
        });
      }
    },
    [flattenedRows, shouldVirtualize, virtualizer],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const rowEl = (event.target as HTMLElement).closest<HTMLElement>(
      '[role="treeitem"]',
    );
    const currentPath = rowEl?.dataset.path;
    if (!currentPath) return;

    const index = pathIndexMap.get(currentPath);
    if (index === undefined) return;
    const current = flattenedRows[index]!;

    const activate = () => {
      event.preventDefault();
      if (current.node.type === "directory") {
        toggleDirectory(current.node.path);
      } else {
        setActivePath(current.node.path);
        onSelect(current.node.path);
      }
    };

    switch (event.key) {
      case "ArrowDown":
      case "j":
        event.preventDefault();
        focusLogicalIndex(index + 1);
        break;
      case "ArrowUp":
      case "k":
        event.preventDefault();
        focusLogicalIndex(index - 1);
        break;
      case "Home":
      case "g":
        event.preventDefault();
        focusLogicalIndex(0);
        break;
      case "End":
      case "G":
        event.preventDefault();
        focusLogicalIndex(flattenedRows.length - 1);
        break;
      case "ArrowRight":
        event.preventDefault();
        if (current.node.type === "directory" && !current.isOpen) {
          toggleDirectory(current.node.path);
        } else {
          focusLogicalIndex(index + 1);
        }
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (current.node.type === "directory" && current.isOpen) {
          toggleDirectory(current.node.path);
        } else if (current.parentPath) {
          const parentIdx = pathIndexMap.get(current.parentPath);
          if (parentIdx !== undefined) focusLogicalIndex(parentIdx);
        }
        break;
      case "Enter":
      case " ":
        activate();
        break;
      default:
        break;
    }
  };

  const virtualItems = shouldVirtualize ? virtualizer.getVirtualItems() : [];
  const renderRows = shouldVirtualize
    ? virtualItems.length > 0
      ? virtualItems.map((item) => ({
          index: item.index,
          start: item.start,
          absolute: true,
        }))
      : flattenedRows
          .slice(0, VIRTUALIZE_THRESHOLD)
          .map((_, index) => ({ index, start: index * ROW_HEIGHT, absolute: true }))
    : flattenedRows.map((_, index) => ({ index, start: 0, absolute: false }));

  return (
    <div
      ref={scrollRef}
      role="tree"
      aria-label="Project files"
      onKeyDown={handleKeyDown}
      className="h-full overflow-x-hidden overflow-y-auto py-1"
    >
      <div
        className="relative w-full"
        style={
          shouldVirtualize ? { height: virtualizer.getTotalSize() } : undefined
        }
      >
        {renderRows.map((entry) => {
          const row = flattenedRows[entry.index];
          if (!row) return null;
          const { node, depth, isOpen, setSize, posInSet } = row;
          const isDir = node.type === "directory";
          const isSelected = !isDir && selectedPath === node.path;

          const description = !isDir
            ? describeFileIndex({
                chunkCount: node.chunkCount ?? 0,
                tokenCount: node.tokenCount ?? 0,
                status: indexStatus,
              })
            : null;

          return (
            <div
              key={node.path}
              role="treeitem"
              aria-level={depth + 1}
              aria-setsize={setSize}
              aria-posinset={posInSet}
              aria-expanded={isDir ? isOpen : undefined}
              aria-selected={isDir ? undefined : isSelected}
              data-path={node.path}
              tabIndex={tabStop === node.path ? 0 : -1}
              className={cn(
                ROW_CLASS,
                entry.absolute ? "absolute top-0 left-0 w-full" : "relative w-full",
              )}
              style={
                entry.absolute
                  ? {
                      height: ROW_HEIGHT,
                      transform: `translateY(${entry.start}px)`,
                    }
                  : { height: ROW_HEIGHT }
              }
            >
              <button
                type="button"
                tabIndex={-1}
                title={node.path}
                onClick={() => {
                  if (isDir) {
                    toggleDirectory(node.path);
                  } else {
                    setActivePath(node.path);
                    onSelect(node.path);
                  }
                }}
                className={cn(
                  "relative flex h-full w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs transition-colors duration-150 outline-none",
                  isSelected
                    ? "bg-[var(--cv-accent-soft)] text-foreground font-medium shadow-[inset_2px_0_0_var(--primary)]"
                    : !isDir && (node.isLockfile || node.isMinified)
                      ? "text-muted-foreground/55 hover:bg-accent/40 hover:text-muted-foreground"
                      : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
                style={{ paddingLeft: `${depth * 12 + 8}px` }}
              >
                {depth > 0 &&
                  Array.from({ length: depth }).map((_, guideIdx) => (
                    <span
                      key={guideIdx}
                      aria-hidden="true"
                      className="bg-border/60 pointer-events-none absolute top-0 bottom-0 w-px"
                      style={{ left: `${guideIdx * 12 + 14}px` }}
                    />
                  ))}
                {isDir ? (
                  <>
                    <ChevronRight
                      aria-hidden="true"
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 transition-transform duration-150",
                        isOpen && "rotate-90",
                      )}
                    />
                    {isOpen ? (
                      <FolderOpen
                        aria-hidden="true"
                        className="text-muted-foreground h-3.5 w-3.5 shrink-0"
                      />
                    ) : (
                      <Folder
                        aria-hidden="true"
                        className="text-muted-foreground h-3.5 w-3.5 shrink-0"
                      />
                    )}
                    <span className="truncate font-medium">{node.name}</span>
                    <span className="ml-auto flex shrink-0 items-center pl-2">
                      <IndexDot
                        state={node.indexState ?? "not-indexed"}
                        status={indexStatus}
                        dimmed
                        title={directoryIndexTitle(node.indexState)}
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-3.5 shrink-0" aria-hidden="true" />
                    {getFileIcon(node)}
                    <span className="truncate">{node.name}</span>
                    {description && (
                      <span className="sr-only">, {description.label}</span>
                    )}
                    <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
                      {(node.lines ?? 0) > 0 && (
                        <span
                          className="text-muted-foreground/70 hidden font-mono text-[10px] tabular-nums sm:inline"
                          aria-label={`${formatCount(node.lines ?? 0)} ${(node.lines ?? 0) === 1 ? "line" : "lines"}`}
                          title={`${formatCount(node.lines ?? 0)} ${(node.lines ?? 0) === 1 ? "line" : "lines"}`}
                        >
                          {formatCount(node.lines ?? 0)}L
                        </span>
                      )}
                      <IndexDot
                        state={node.indexState ?? "not-indexed"}
                        chunks={node.chunkCount}
                        tokens={node.tokenCount}
                        status={indexStatus}
                      />
                    </span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(FileTree);
