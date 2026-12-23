"use client";

/**
 * Code Viewer — orchestrator (/code-viewer/[projectId]).
 *
 * Three resizable, collapsible panels via shadcn/ui `ResizablePanelGroup`:
 * - Left: virtualized searchable file explorer (drawer on mobile)
 * - Center: tabs, breadcrumbs, Shiki reading surface (with line selection,
 *   wrap toggle, find-in-file, copy, download, GitHub link), or README +
 *   repo overview when no file is open
 * - Right: Ask (file/range contextual Q&A with clickable amber citations and
 *   credit cost) & Outline (functions/classes) (drawer on mobile)
 *
 * URL holds `?file=` and optional `?line=` (`N` or `N-M`); switching files
 * clears stale `?line=`.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  AlertTriangle,
  ExternalLink,
  FileWarning,
  FolderOpen,
  Keyboard,
  Loader2,
  PanelLeft,
  PanelRight,
  PanelRightClose,
  RefreshCw,
  Search,
  WrapText,
} from "lucide-react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Button } from "@/shared/components/ui/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/shared/components/ui/resizable";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/lib/utils";
import { formatBytes, formatCount } from "@/shared/lib/format";
import { describeFileIndex } from "@/src/lib/file-index-state";
import {
  useFileContent,
  useIndexedProjectFiles,
} from "@/features/projects/hooks/use-project";
import { trpc } from "@/src/lib/trpc/client";
import type { RepoBriefing } from "@/db/schema";
import AskOutlinePanel, { type RightPanelTab } from "./ask-outline-panel";
import CodeCommandBar, { type FileFacts } from "./code-command-bar";
import CodeSurface, { type LineRange } from "./code-surface";
import CommandPalette from "./command-palette";
import ExplorerRail from "./explorer-rail";
import FileActions from "./file-actions";
import InstrumentStrip from "./instrument-strip";
import ReadmeOverview from "./readme-overview";
import { recordGlobalRecentFile } from "./recent-repos";
import ShortcutSheet from "./shortcut-sheet";
import TabStrip, { type ViewerTab } from "./tab-strip";
import { useShikiTheme } from "./use-shiki-theme";
import { isTypingTarget, resolveViewerCommand } from "./viewer-keys";
import {
  applyIndexFilter,
  buildFileTree,
  filterViewerFiles,
  summarizeIndexedFiles,
  type FileEntry,
} from "./utils";
import {
  clampProgress,
  formatViewerStrip,
  type ViewerIndexProject,
} from "./file-stats";
import {
  initialViewerState,
  readRecentPaths,
  resolveActivePath,
  viewerReducer,
  writeRecentPaths,
} from "./viewer-state";

type ViewerFill = "page" | "embedded";

interface ViewerProjectMeta extends ViewerIndexProject {
  totalBranches?: number;
  lastSyncedAt?: Date | string | null;
  githubUrl?: string;
  projectName?: string;
  embeddingError?: string | null;
  briefing?: RepoBriefing | null;
}

interface CodeViewerProps {
  projectId: string;
  /** `"page"` only for the route mount; the workspace tab uses the default. */
  fill?: ViewerFill;
}

const LARGE_FILE_BYTES = 200_000;
const LARGE_FILE_LINES = 5_000;

const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "bmp",
  "tiff",
  "pdf",
  "zip",
  "tar",
  "gz",
  "7z",
  "rar",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "mp4",
  "mov",
  "webm",
  "mp3",
  "wav",
  "ogg",
  "flac",
  "wasm",
  "bin",
  "exe",
  "dll",
  "so",
  "dylib",
  "dmg",
  "sqlite",
  "db",
]);

function normalizePath(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withoutDot = trimmed.replace(/^\.\//, "");
  return withoutDot.startsWith("/") ? withoutDot : `/${withoutDot}`;
}

function parseLineParam(value: string | null): LineRange | null {
  if (!value) return null;
  const match = /^(\d+)(?:-(\d+))?$/.exec(value.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  if (!Number.isFinite(start) || start < 1) return null;
  if (!Number.isFinite(end) || end < start) return { start, end: start };
  return { start: Math.floor(start), end: Math.floor(end) };
}

function isBinaryExtension(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return BINARY_EXTENSIONS.has(ext);
}

function hasBinaryContent(content: string): boolean {
  const sample = content.slice(0, 8192);
  return sample.includes("\u0000");
}

function isDesktopViewport(): boolean {
  if (typeof window === "undefined") return true;
  return window.innerWidth >= 1024;
}

export default function CodeViewer({
  projectId,
  fill = "embedded",
}: CodeViewerProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const utils = trpc.useUtils();

  const [state, dispatch] = useReducer(viewerReducer, undefined, () =>
    initialViewerState(),
  );
  const [explicitOverview, setExplicitOverview] = useState(false);

  // Desktop collapsible panels vs mobile slide-over drawers.
  const [railOpen, setRailOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightPanelTab>("ask");

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [selectedRange, setSelectedRange] = useState<LineRange | null>(null);
  const [forceHighlightPath, setForceHighlightPath] = useState<string | null>(
    null,
  );
  const [lineTarget, setLineTarget] = useState<{
    path: string;
    range: LineRange;
  } | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const questionCounterRef = useRef(0);

  const leftPanelRef = useRef<PanelImperativeHandle | null>(null);
  const rightPanelRef = useRef<PanelImperativeHandle | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const hydratedFor = useRef<string | null>(null);

  const { theme, selectTheme } = useShikiTheme();

  // ─── Data ────────────────────────────────────────────────────────────────
  const filesQuery = useIndexedProjectFiles(projectId);
  const files = useMemo<FileEntry[]>(
    () => (filesQuery.data?.files ?? []) as FileEntry[],
    [filesQuery.data],
  );
  const project = filesQuery.data?.project as ViewerProjectMeta | undefined;
  const projectStatus = project?.status ?? "pending";
  const githubUrl = project?.githubUrl;
  const projectName = project?.projectName || "Repository";

  const available = useMemo(
    () => new Set(files.map((file) => file.path)),
    [files],
  );

  // ─── Filtering ───────────────────────────────────────────────────────────
  const summary = useMemo(() => summarizeIndexedFiles(files), [files]);
  const counts = useMemo(
    () => ({
      all: files.length,
      searchable: summary.indexed,
      notIndexed: summary.notIndexed,
    }),
    [files.length, summary.indexed, summary.notIndexed],
  );
  const matched = useMemo(
    () => filterViewerFiles(files, state.query),
    [files, state.query],
  );
  const filtered = useMemo(
    () => applyIndexFilter(matched, state.filter),
    [matched, state.filter],
  );
  const tree = useMemo(() => buildFileTree(filtered), [filtered]);
  const strip = useMemo(
    () =>
      formatViewerStrip(summary, {
        status: project?.status ?? "pending",
        repoFileCount: project?.repoFileCount ?? null,
        estimatedTokens: project?.estimatedTokens ?? null,
      }),
    [summary, project],
  );

  const tabs = useMemo<ViewerTab[]>(
    () =>
      state.recentPaths.map((path) => {
        const name = path.split("/").pop() ?? path;
        const parent = path.slice(0, path.length - name.length - 1) || undefined;
        return { path, name, parent };
      }),
    [state.recentPaths],
  );

  // ─── Recents: hydrate once, then persist on change ───────────────────────
  useEffect(() => {
    if (hydratedFor.current === projectId || available.size === 0) return;
    hydratedFor.current = projectId;
    dispatch({
      type: "hydrate-recent",
      paths: readRecentPaths(projectId, available),
      available,
    });
  }, [projectId, available]);

  useEffect(() => {
    if (state.recentPaths.length === 0) return;
    writeRecentPaths(projectId, state.recentPaths);
  }, [projectId, state.recentPaths]);

  // ─── URL Selection (no auto-select so empty URL shows README & overview) ─
  const requestedPath = normalizePath(searchParams?.get("file") ?? null);
  const rawLineParam = searchParams?.get("line") ?? null;
  const parsedLineRange = useMemo(
    () => parseLineParam(rawLineParam),
    [rawLineParam],
  );
  const isMissingRequestedFile =
    !filesQuery.isLoading &&
    files.length > 0 &&
    requestedPath !== null &&
    !available.has(requestedPath);

  const selectedPath = useMemo(() => {
    if (explicitOverview && !requestedPath) return null;
    if (isMissingRequestedFile) return null;
    return resolveActivePath({
      files: available,
      selectedPath: state.selectedPath,
      requestedPath,
      autoSelectedPath: null,
    });
  }, [
    available,
    explicitOverview,
    isMissingRequestedFile,
    requestedPath,
    state.selectedPath,
  ]);

  const activeFile = useMemo(
    () => files.find((file) => file.path === selectedPath) ?? null,
    [files, selectedPath],
  );

  const readmeFile = useMemo(
    () => files.find((file) => /^\/readme(\.mdx?)?$/i.test(file.path)) ?? null,
    [files],
  );

  const contentQuery = useFileContent(projectId, activeFile?.id);
  const readmeQuery = useFileContent(
    projectId,
    !activeFile && !isMissingRequestedFile ? readmeFile?.id : undefined,
  );
  const content = contentQuery.data ?? "";

  // Record viewed file for cross-repo "Recently viewed files" on /code-viewer.
  useEffect(() => {
    if (!activeFile || !project?.projectName) return;
    recordGlobalRecentFile({
      projectId,
      projectName: project.projectName,
      path: activeFile.path,
      language: activeFile.language || "text",
    });
  }, [activeFile, project?.projectName, projectId]);

  // Clear per-file transient state when switching files.
  useEffect(() => {
    setSelectedRange(null);
    setFindOpen(false);
  }, [selectedPath]);

  // Sync deep-linked `?line=` into amber highlight target.
  useEffect(() => {
    if (!parsedLineRange || !requestedPath) return;
    setLineTarget((prev) =>
      prev &&
      prev.path === requestedPath &&
      prev.range.start === parsedLineRange.start &&
      prev.range.end === parsedLineRange.end
        ? prev
        : { path: requestedPath, range: parsedLineRange },
    );
  }, [requestedPath, parsedLineRange]);

  const activeHighlightRange =
    lineTarget?.path === selectedPath ? lineTarget.range : null;

  // ─── Panel Toggles ───────────────────────────────────────────────────────
  const toggleRail = useCallback(() => {
    if (!isDesktopViewport()) {
      setMobileRailOpen((open) => !open);
      return;
    }
    const handle = leftPanelRef.current;
    if (!handle) {
      setRailOpen((open) => !open);
      return;
    }
    if (handle.isCollapsed()) {
      handle.expand();
      setRailOpen(true);
    } else {
      handle.collapse();
      setRailOpen(false);
    }
  }, []);

  const toggleRight = useCallback(() => {
    if (!isDesktopViewport()) {
      setMobileRightOpen((open) => !open);
      return;
    }
    const handle = rightPanelRef.current;
    if (!handle) {
      setRightOpen((open) => !open);
      return;
    }
    if (handle.isCollapsed()) {
      handle.expand();
      setRightOpen(true);
    } else {
      handle.collapse();
      setRightOpen(false);
    }
  }, []);

  const openRightPanel = useCallback((tab?: RightPanelTab) => {
    if (tab) setRightTab(tab);
    if (!isDesktopViewport()) {
      setMobileRightOpen(true);
      return;
    }
    if (rightPanelRef.current?.isCollapsed()) {
      rightPanelRef.current.expand();
    }
    setRightOpen(true);
  }, []);

  // ─── Navigation & Actions ────────────────────────────────────────────────
  const replaceUrl = useCallback(
    (filePath: string | null, line?: LineRange | null) => {
      const next = new URLSearchParams(searchParams?.toString() ?? "");
      if (filePath) next.set("file", filePath);
      else next.delete("file");

      if (line) {
        next.set(
          "line",
          line.start === line.end ? `${line.start}` : `${line.start}-${line.end}`,
        );
      } else {
        // Always clear stale ?line= when switching files without a line target.
        next.delete("line");
      }

      const qs = next.toString();
      router.replace(qs ? `?${qs}` : "?", { scroll: false });
    },
    [router, searchParams],
  );

  const selectFile = useCallback(
    (path: string, targetRange?: LineRange | null) => {
      if (!available.has(path)) return;
      setExplicitOverview(false);
      dispatch({ type: "select-file", path, available });
      if (targetRange) {
        setLineTarget({ path, range: targetRange });
      } else {
        setLineTarget(null);
      }
      replaceUrl(path, targetRange ?? null);
      if (!isDesktopViewport()) setMobileRailOpen(false);
    },
    [available, replaceUrl],
  );

  const openOverview = useCallback(() => {
    setExplicitOverview(true);
    setLineTarget(null);
    replaceUrl(null, null);
  }, [replaceUrl]);

  const handleCloseTab = useCallback(
    (closedPath: string) => {
      const remaining = state.recentPaths.filter((p) => p !== closedPath);
      dispatch({ type: "close-recent", path: closedPath });
      if (selectedPath === closedPath) {
        const nextPath = remaining[0] ?? null;
        if (nextPath) {
          selectFile(nextPath);
        } else {
          openOverview();
        }
      }
    },
    [openOverview, selectFile, selectedPath, state.recentPaths],
  );

  const resyncMutation = trpc.project.resync.useMutation({
    onSuccess: () => {
      toast.success("Re-sync started");
      void utils.project.getIndexedFiles.invalidate({ projectId });
    },
    onError: (err) => {
      toast.error(err.message || "Could not re-sync repository");
    },
  });

  const facts: FileFacts | null = useMemo(() => {
    if (!activeFile) return null;
    return {
      lines: activeFile.lines ?? 0,
      bytes: activeFile.bytes ?? 0,
      chunks: activeFile.chunkCount ?? 0,
      tokens: activeFile.tokenCount ?? 0,
      indexState: activeFile.indexState ?? "not-indexed",
      status: projectStatus,
    };
  }, [activeFile, projectStatus]);

  const indexDescription = useMemo(
    () =>
      facts
        ? describeFileIndex({
            chunkCount: facts.chunks,
            tokenCount: facts.tokens,
            status: facts.status,
          })
        : null,
    [facts],
  );

  const copyText = useCallback(async (value: string) => {
    try {
      await navigator.clipboard?.writeText(value);
    } catch {
      // Clipboard unavailable on insecure origins
    }
  }, []);

  const copyPath = useCallback(() => {
    if (activeFile) {
      void copyText(activeFile.path);
      toast.success("Path copied");
    }
  }, [activeFile, copyText]);

  const copyLink = useCallback(
    (range?: LineRange) => {
      if (!activeFile) return;
      const params = new URLSearchParams({ file: activeFile.path });
      if (range) {
        params.set(
          "line",
          range.start === range.end
            ? `${range.start}`
            : `${range.start}-${range.end}`,
        );
      }
      void copyText(
        `${window.location.origin}/code-viewer/${projectId}?${params.toString()}`,
      );
      if (range) replaceUrl(activeFile.path, range);
    },
    [activeFile, copyText, projectId, replaceUrl],
  );

  const handleExplainSelection = useCallback(
    (range: LineRange) => {
      if (!activeFile) return;
      setSelectedRange(range);
      openRightPanel("ask");
      questionCounterRef.current += 1;
      const label =
        range.start === range.end
          ? `line ${range.start}`
          : `lines ${range.start}-${range.end}`;
      setPendingQuestion({
        id: questionCounterRef.current,
        text: `Explain ${label} of ${activeFile.path}.`,
      });
    },
    [activeFile, openRightPanel],
  );

  const handleJumpToCitation = useCallback(
    (path: string, line?: number) => {
      const range = line ? { start: line, end: line } : null;
      selectFile(path, range);
    },
    [selectFile],
  );

  const handleJumpToLine = useCallback(
    (line: number) => {
      if (!activeFile) return;
      const range = { start: line, end: line };
      setLineTarget({ path: activeFile.path, range });
      replaceUrl(activeFile.path, range);
    },
    [activeFile, replaceUrl],
  );

  // ─── Keyboard ────────────────────────────────────────────────────────────
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const command = resolveViewerCommand({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        typing: isTypingTarget(event.target),
      });
      if (!command) return;

      switch (command) {
        case "open-palette":
          event.preventDefault();
          setPaletteOpen((open) => !open);
          break;
        case "toggle-rail":
          event.preventDefault();
          toggleRail();
          break;
        case "focus-search":
          event.preventDefault();
          if (isDesktopViewport()) {
            leftPanelRef.current?.expand();
            setRailOpen(true);
          } else {
            setMobileRailOpen(true);
          }
          requestAnimationFrame(() => searchRef.current?.focus());
          break;
        case "toggle-insights":
          event.preventDefault();
          toggleRight();
          break;
        case "show-shortcuts":
          event.preventDefault();
          setShortcutsOpen(true);
          break;
        default:
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleRail, toggleRight]);

  const hasFiles = files.length > 0;
  const isIndexing =
    projectStatus === "processing" || projectStatus === "pending";
  const isFailed = projectStatus === "failed";
  const shownProgress = clampProgress(project?.progress ?? null);

  const isBinaryActive =
    Boolean(activeFile && content && hasBinaryContent(content));
  const isLargeActive = Boolean(
    activeFile &&
      !isBinaryActive &&
      ((activeFile.bytes ?? 0) > LARGE_FILE_BYTES ||
        (activeFile.lines ?? 0) > LARGE_FILE_LINES ||
        content.length > LARGE_FILE_BYTES),
  );
  const usePlainText =
    isLargeActive && forceHighlightPath !== activeFile?.path;

  const railProps = useMemo(
    () => ({
      query: state.query,
      onQueryChange: (value: string) =>
        dispatch({ type: "set-query", query: value }),
      filter: state.filter,
      onFilterChange: (next: typeof state.filter) =>
        dispatch({ type: "set-filter", filter: next }),
      counts,
      tree,
      visibleCount: filtered.length,
      totalCount: files.length,
      selectedPath: selectedPath ?? "",
      onSelectFile: (path: string) => selectFile(path),
      onClose: toggleRail,
      onOpenPalette: () => setPaletteOpen(true),
      indexStatus: projectStatus,
    }),
    [
      counts,
      files.length,
      filtered.length,
      projectStatus,
      selectFile,
      selectedPath,
      state.filter,
      state.query,
      toggleRail,
      tree,
    ],
  );

  const rightPanelContent = (
    <AskOutlinePanel
      projectId={projectId}
      activeFilePath={activeFile?.path ?? null}
      activeFileContent={content}
      activeFileLanguage={activeFile?.language ?? "text"}
      selectedRange={selectedRange}
      onClearRange={() => setSelectedRange(null)}
      availablePaths={available}
      askDisabledReason={
        isIndexing
          ? "Indexing is still running. Ask will unlock once files are indexed."
          : isFailed
            ? "Indexing failed. Re-sync the repository to ask questions."
            : activeFile
              ? indexDescription?.askDisabledReason ?? null
              : null
      }
      activeTab={rightTab}
      onTabChange={setRightTab}
      onJumpToCitation={handleJumpToCitation}
      onJumpToLine={handleJumpToLine}
      onClose={toggleRight}
      pendingQuestion={pendingQuestion}
      onPendingQuestionHandled={() => setPendingQuestion(null)}
    />
  );

  const skippedCount =
    project?.repoFileCount && project.repoFileCount > files.length
      ? project.repoFileCount - files.length
      : 0;

  const centerBody = () => {
    if (filesQuery.isLoading) {
      return <ViewerSkeleton />;
    }
    if (filesQuery.isError) {
      return (
        <ViewerError
          message="Could not load the files for this project."
          onRetry={() => void filesQuery.refetch()}
          isRetrying={filesQuery.isFetching}
        />
      );
    }
    if (!hasFiles) {
      return (
        <ViewerEmpty
          githubUrl={githubUrl}
          isSyncing={resyncMutation.isPending}
          onResync={() => resyncMutation.mutate({ projectId })}
        />
      );
    }
    if (isMissingRequestedFile && requestedPath) {
      const looksBinary = isBinaryExtension(requestedPath);
      const githubFileUrl = githubUrl
        ? `${githubUrl.replace(/\/$/, "")}/blob/HEAD/${requestedPath.replace(/^\/+/, "")}`
        : null;
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <FileWarning
            className="text-muted-foreground h-6 w-6"
            aria-hidden="true"
          />
          <p className="text-foreground text-sm font-medium">
            {looksBinary ? "Binary file" : "File not found"}
          </p>
          <p className="text-muted-foreground max-w-md font-mono text-xs break-all">
            {requestedPath}
          </p>
          <p className="text-muted-foreground max-w-sm text-xs">
            {looksBinary
              ? "Binary files are skipped during ingestion and cannot be previewed inline."
              : skippedCount > 0
                ? `This path is not in the stored snapshot (${formatCount(skippedCount)} binary, >1 MB, or ignored files were skipped).`
                : "This path does not exist in the stored repository snapshot."}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <Button variant="outline" size="sm" onClick={openOverview}>
              Back to overview
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPaletteOpen(true)}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Quick open (⌘P)
            </Button>
            {githubFileUrl && (
              <Button asChild variant="outline" size="sm">
                <a
                  href={githubFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open on GitHub
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </Button>
            )}
          </div>
        </div>
      );
    }
    if (!activeFile) {
      return (
        <ReadmeOverview
          projectName={projectName}
          briefing={project?.briefing ?? null}
          readmeContent={readmeQuery.data ?? null}
          readmePath={readmeFile?.path ?? null}
          fileCount={files.length}
          totalBranches={project?.totalBranches ?? 0}
          suggestions={heaviestPaths(files)}
          onPickFile={(path) => selectFile(path)}
        />
      );
    }
    if (contentQuery.isLoading) {
      return <ViewerSkeleton variant="code" />;
    }
    if (contentQuery.isError) {
      return (
        <ViewerError
          compact
          message="Could not load this file."
          onRetry={() => void contentQuery.refetch()}
          isRetrying={contentQuery.isFetching}
        />
      );
    }
    if (isBinaryActive) {
      const githubFileUrl = githubUrl
        ? `${githubUrl.replace(/\/$/, "")}/blob/HEAD/${activeFile.path.replace(/^\/+/, "")}`
        : null;
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <FileWarning
            className="text-muted-foreground h-6 w-6"
            aria-hidden="true"
          />
          <p className="text-foreground text-sm font-medium">
            Binary file cannot be displayed
          </p>
          <p className="text-muted-foreground font-mono text-xs">
            {activeFile.path} · {formatBytes(activeFile.bytes ?? 0)}
          </p>
          {githubFileUrl && (
            <Button asChild variant="outline" size="sm">
              <a href={githubFileUrl} target="_blank" rel="noopener noreferrer">
                Open on GitHub
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Button>
          )}
        </div>
      );
    }
    return (
      <>
        {isLargeActive && (
          <div className="border-border bg-muted/40 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">
              Large file ({formatCount(activeFile.lines ?? 0)} lines ·{" "}
              {formatBytes(activeFile.bytes ?? content.length)}).{" "}
              {usePlainText
                ? "Syntax highlighting is paused for fast scrolling."
                : "Full syntax highlighting enabled."}
            </span>
            <button
              type="button"
              onClick={() =>
                setForceHighlightPath((prev) =>
                  prev === activeFile.path ? null : activeFile.path,
                )
              }
              className="text-foreground cursor-pointer font-medium underline decoration-border underline-offset-2 hover:decoration-foreground"
            >
              {usePlainText ? "Highlight anyway" : "Pause highlighting"}
            </button>
          </div>
        )}
        <CodeSurface
          content={content}
          language={activeFile.language || "text"}
          theme={theme}
          highlightRange={activeHighlightRange}
          lineCount={facts?.lines ?? 0}
          wrap={wrap}
          plainText={usePlainText}
          findOpen={findOpen}
          onCloseFind={() => setFindOpen(false)}
          selectedRange={selectedRange}
          onSelectRange={setSelectedRange}
          onExplainSelection={handleExplainSelection}
          onCopyLinkToRange={copyLink}
        />
      </>
    );
  };

  return (
    <TooltipProvider delayDuration={200}>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.16 }}>
        <div
          className={cn(
            "border-border bg-background flex w-full flex-1 flex-col overflow-hidden",
            fill === "page"
              ? "min-h-0"
              : "h-[640px] rounded-xl border lg:h-[720px]",
          )}
        >
          {/* ─── Desktop 3-panel resizable workspace ───────────────────── */}
          <div className="hidden min-h-0 flex-1 lg:flex">
            <ResizablePanelGroup
              orientation="horizontal"
              id={`code-viewer-panels-${projectId}`}
            >
              <ResizablePanel
                id="explorer"
                panelRef={leftPanelRef}
                defaultSize="20%"
                minSize="14%"
                maxSize="34%"
                collapsible
                collapsedSize="0%"
                onResize={(size) => {
                  const collapsed = size.asPercentage === 0;
                  setRailOpen(!collapsed);
                }}
                className="bg-card overflow-hidden"
              >
                <aside
                  aria-label="Project files"
                  className="flex h-full min-h-0 flex-col"
                >
                  <ExplorerRail {...railProps} searchRef={searchRef} />
                </aside>
              </ResizablePanel>

              <ResizableHandle />

              <ResizablePanel id="center" minSize="35%" className="bg-background">
                <section
                  aria-label="Code"
                  className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
                >
                  {isIndexing && hasFiles && (
                    <div
                      role="status"
                      className="border-border bg-muted/50 flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-xs whitespace-nowrap"
                    >
                      <Loader2
                        className="text-foreground h-3.5 w-3.5 shrink-0 animate-spin"
                        aria-hidden="true"
                      />
                      <span className="text-foreground">
                        Indexing in progress
                        {shownProgress !== null ? ` (${shownProgress}%)` : "…"}
                      </span>
                      <span className="text-muted-foreground hidden sm:inline">
                        Files can be read immediately; Ask unlocks as chunks finish.
                      </span>
                    </div>
                  )}

                  {isFailed && (
                    <div
                      role="alert"
                      className="border-border bg-rose-500/10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
                    >
                      <span className="text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        {project?.embeddingError ||
                          "Repository indexing failed."}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 gap-1 px-2 text-[11px]"
                        disabled={resyncMutation.isPending}
                        onClick={() => resyncMutation.mutate({ projectId })}
                      >
                        <RefreshCw
                          className={cn(
                            "h-3 w-3",
                            resyncMutation.isPending && "animate-spin",
                          )}
                          aria-hidden="true"
                        />
                        Re-sync
                      </Button>
                    </div>
                  )}

                  {hasFiles && tabs.length > 0 && (
                    <TabStrip
                      tabs={tabs}
                      activePath={selectedPath}
                      onSelect={(path) => selectFile(path)}
                      onClose={handleCloseTab}
                    />
                  )}

                  {activeFile ? (
                    <CodeCommandBar
                      filePath={activeFile.path}
                      content={content}
                      githubUrl={githubUrl}
                      facts={facts as FileFacts}
                      indexLabel={indexDescription?.label ?? ""}
                      onSelectFolder={(prefix) => {
                        leftPanelRef.current?.expand();
                        setRailOpen(true);
                        dispatch({ type: "set-query", query: prefix });
                      }}
                      railOpen={railOpen}
                      onToggleRail={toggleRail}
                      rightOpen={rightOpen}
                      onToggleRight={toggleRight}
                      wrap={wrap}
                      onToggleWrap={() => setWrap((w) => !w)}
                      findOpen={findOpen}
                      onToggleFind={() => setFindOpen((f) => !f)}
                      actions={
                        <FileActions
                          filePath={activeFile.path}
                          projectId={projectId}
                          content={content}
                          indexState={facts?.indexState ?? "not-indexed"}
                          askDisabledReason={
                            indexDescription?.askDisabledReason ?? null
                          }
                          isAskPending={false}
                          onAsk={() => openRightPanel("ask")}
                          theme={theme}
                          onSelectTheme={selectTheme}
                          onShowShortcuts={() => setShortcutsOpen(true)}
                        />
                      }
                    />
                  ) : (
                    hasFiles && (
                      <div className="border-border bg-card flex h-10 shrink-0 items-center gap-1.5 border-b px-2">
                        {!railOpen && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={toggleRail}
                                aria-label="Show file explorer"
                                className="text-muted-foreground hover:text-foreground h-7 w-7"
                              >
                                <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Show explorer (⌘B)</TooltipContent>
                          </Tooltip>
                        )}
                        <span className="text-muted-foreground truncate px-1 text-xs">
                          Overview
                        </span>
                        <div className="ms-auto flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPaletteOpen(true)}
                            className="text-muted-foreground hover:text-foreground h-7 gap-1.5 px-2 text-xs"
                          >
                            <Search className="h-3.5 w-3.5" aria-hidden="true" />
                            Quick open
                            <kbd className="border-border bg-muted rounded border px-1 font-mono text-[10px]">
                              ⌘P
                            </kbd>
                          </Button>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setShortcutsOpen(true)}
                                aria-label="Keyboard shortcuts"
                                className="text-muted-foreground hover:text-foreground h-7 w-7"
                              >
                                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Shortcuts (?)</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={toggleRight}
                                aria-pressed={rightOpen}
                                aria-label={
                                  rightOpen
                                    ? "Hide Ask and Outline panel"
                                    : "Show Ask and Outline panel"
                                }
                                className={cn(
                                  "text-muted-foreground hover:text-foreground h-7 w-7",
                                  rightOpen && "bg-accent text-foreground",
                                )}
                              >
                                {rightOpen ? (
                                  <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              {rightOpen ? "Hide panel (T)" : "Ask & Outline (T)"}
                            </TooltipContent>
                          </Tooltip>
                        </div>
                      </div>
                    )
                  )}

                  <div className="flex min-h-0 flex-1 flex-col">
                    {centerBody()}
                  </div>
                </section>
              </ResizablePanel>

              <ResizableHandle />

              <ResizablePanel
                id="ask-outline"
                panelRef={rightPanelRef}
                defaultSize="26%"
                minSize="18%"
                maxSize="42%"
                collapsible
                collapsedSize="0%"
                onResize={(size) => {
                  const collapsed = size.asPercentage === 0;
                  setRightOpen(!collapsed);
                }}
                className="bg-card overflow-hidden"
              >
                <aside
                  aria-label="Ask and Outline"
                  className="flex h-full min-h-0 flex-col"
                >
                  {rightPanelContent}
                </aside>
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>

          {/* ─── Mobile / tablet single-pane layout with drawers ────────── */}
          <div className="flex min-h-0 flex-1 flex-col lg:hidden">
            <div className="border-border bg-card flex h-10 shrink-0 items-center gap-1 border-b px-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMobileRailOpen(true)}
                className="h-7 gap-1 px-2 text-xs"
              >
                <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Files
              </Button>
              <span className="text-foreground min-w-0 flex-1 truncate text-center font-mono text-xs">
                {activeFile ? activeFile.path.split("/").pop() : "Overview"}
              </span>
              {activeFile && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-pressed={wrap}
                  aria-label="Toggle word wrap"
                  onClick={() => setWrap((w) => !w)}
                  className={cn(
                    "text-muted-foreground hover:text-foreground h-7 w-7 shrink-0",
                    wrap && "bg-accent text-foreground",
                  )}
                >
                  <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMobileRightOpen(true)}
                className="h-7 gap-1 px-2 text-xs"
              >
                Ask
                <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>

            {isIndexing && hasFiles && (
              <div
                role="status"
                className="border-border bg-muted/40 flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-xs"
              >
                <Loader2
                  className="text-foreground h-3.5 w-3.5 shrink-0 animate-spin"
                  aria-hidden="true"
                />
                <span className="text-foreground">
                  Indexing in progress
                  {shownProgress !== null ? ` (${shownProgress}%)` : "…"}
                </span>
              </div>
            )}

            {isFailed && (
              <div
                role="alert"
                className="border-border bg-rose-500/10 flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
              >
                <span className="text-rose-700 dark:text-rose-300 flex min-w-0 items-center gap-1.5 truncate">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {project?.embeddingError || "Repository indexing failed."}
                  </span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                  disabled={resyncMutation.isPending}
                  onClick={() => resyncMutation.mutate({ projectId })}
                >
                  Re-sync
                </Button>
              </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col">
              {centerBody()}
            </div>
          </div>

          {hasFiles && (
            <InstrumentStrip
              strip={strip}
              summary={summary}
              language={activeFile?.language ?? null}
              fileLines={activeFile?.lines ?? null}
              fileBytes={activeFile?.bytes ?? null}
              totalBranches={project?.totalBranches ?? 0}
              lastSyncedAt={project?.lastSyncedAt ?? null}
              progress={project?.progress ?? null}
              onShowRightPanel={() => openRightPanel()}
            />
          )}

          {/* ─── Mobile explorer drawer ─────────────────────────────────── */}
          <AnimatePresence initial={false}>
            {mobileRailOpen && (
              <>
                <motion.div
                  key="mobile-rail-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="fixed inset-0 z-40 bg-black/50 lg:hidden"
                  onClick={() => setMobileRailOpen(false)}
                  aria-hidden="true"
                />
                <motion.aside
                  key="mobile-rail-sheet"
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Project files"
                  className="border-border bg-card fixed inset-y-0 start-0 z-50 w-72 max-w-[85vw] overflow-hidden border-e lg:hidden"
                >
                  <ExplorerRail {...railProps} searchRef={searchRef} />
                </motion.aside>
              </>
            )}
          </AnimatePresence>

          {/* ─── Mobile Ask & Outline drawer ────────────────────────────── */}
          <AnimatePresence initial={false}>
            {mobileRightOpen && (
              <>
                <motion.div
                  key="mobile-right-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="fixed inset-0 z-40 bg-black/50 lg:hidden"
                  onClick={() => setMobileRightOpen(false)}
                  aria-hidden="true"
                />
                <motion.aside
                  key="mobile-right-sheet"
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Ask and Outline"
                  className="border-border bg-card fixed inset-y-0 end-0 z-50 w-80 max-w-[90vw] overflow-hidden border-s lg:hidden"
                >
                  {rightPanelContent}
                </motion.aside>
              </>
            )}
          </AnimatePresence>
        </div>

        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          files={files}
          indexStatus={projectStatus}
          onSelectFile={(path) => selectFile(path)}
          onToggleInsights={toggleRight}
          onCopyPath={copyPath}
          onCopyLink={() => copyLink()}
          onAsk={() => openRightPanel("ask")}
          onShowShortcuts={() => setShortcutsOpen(true)}
          canAsk={Boolean(activeFile && indexDescription?.askDisabledReason == null)}
        />
        <ShortcutSheet open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      </MotionConfig>
    </TooltipProvider>
  );
}

function heaviestPaths(files: readonly FileEntry[]): string[] {
  return files
    .slice()
    .sort((a, b) => (b.tokenCount ?? 0) - (a.tokenCount ?? 0))
    .slice(0, 4)
    .map((file) => file.path);
}

function ViewerSkeleton({ variant = "full" }: { variant?: "full" | "code" }) {
  const rows = variant === "code" ? 18 : 14;
  return (
    <div
      role="status"
      className={cn(
        "flex min-h-0 flex-1 flex-col space-y-2 p-4",
        variant === "code" && "bg-background",
      )}
    >
      <span className="sr-only">
        {variant === "code" ? "Loading file…" : "Loading repository files…"}
      </span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex gap-4"
          style={{ opacity: Math.max(0.25, 1 - index * 0.04) }}
        >
          <div className="bg-muted h-4 w-8 animate-pulse rounded" />
          <div
            className="bg-muted/60 h-4 animate-pulse rounded"
            style={{ width: `${30 + ((index * 37) % 50)}%` }}
          />
        </div>
      ))}
    </div>
  );
}

function ViewerError({
  message = "Could not load the files for this project.",
  onRetry,
  isRetrying = false,
  compact = false,
}: {
  message?: string;
  onRetry: () => void;
  isRetrying?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-3 text-center",
        compact ? "p-6" : "p-8",
      )}
    >
      <AlertTriangle className="text-destructive h-5 w-5" aria-hidden="true" />
      <p className="text-foreground text-sm font-medium">{message}</p>
      <p className="text-muted-foreground max-w-sm text-xs">
        The index is unavailable right now. Retrying re-reads the same project.
      </p>
      <Button
        variant="outline"
        size="sm"
        onClick={onRetry}
        disabled={isRetrying}
        className="gap-1.5"
      >
        {isRetrying ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        Try again
      </Button>
    </div>
  );
}

function ViewerEmpty({
  githubUrl,
  isSyncing,
  onResync,
}: {
  githubUrl?: string;
  isSyncing: boolean;
  onResync: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <FolderOpen
        className="text-muted-foreground h-6 w-6"
        aria-hidden="true"
      />
      <p className="text-foreground text-sm font-medium">No files stored yet</p>
      <p className="text-muted-foreground max-w-sm text-xs">
        Files are copied during ingestion. Binary files, files over 1 MB,
        dependencies, and ignored paths are skipped.
      </p>
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={isSyncing}
          onClick={onResync}
          className="gap-1.5"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")}
            aria-hidden="true"
          />
          Re-sync repository
        </Button>
        {githubUrl && (
          <Button asChild variant="outline" size="sm">
            <a href={githubUrl} target="_blank" rel="noopener noreferrer">
              Open on GitHub
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
