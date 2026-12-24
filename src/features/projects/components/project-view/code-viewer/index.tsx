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
  useDeferredValue,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  FileSearch,
  FileText,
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
import { resolveProjectSyncStatus } from "@/src/lib/project-status";
import { formatBytes, formatCount } from "@/shared/lib/format";
import { safeExternalUrl, safeGitHubBlobUrl } from "@/shared/lib/url";
import { describeFileIndex } from "@/src/lib/file-index-state";
import {
  useFileContentMeta,
  useIndexedProjectFiles,
  useResyncProject,
} from "@/features/projects/hooks/use-project";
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
import { useNow } from "../overview/use-now";
import { isTypingTarget, resolveViewerCommand } from "./viewer-keys";
import {
  applyIndexFilter,
  buildFileTree,
  filterViewerFiles,
  isMinifiedPath,
  summarizeIndexedFiles,
  type FileEntry,
} from "./utils";
import { entryPointCandidates } from "./viewer-insights";
import {
  clampProgress,
  formatViewerStrip,
} from "./file-stats";
import {
  initialViewerState,
  readRecentPaths,
  resolveActivePath,
  viewerReducer,
  writeRecentPaths,
} from "./viewer-state";

type ViewerFill = "page" | "embedded";

export interface FileNavigationRequest {
  id: number;
  path: string;
  line: LineRange | null;
}

interface CodeViewerProps {
  projectId: string;
  /** `"page"` only for the route mount; the workspace tab uses the default. */
  fill?: ViewerFill;
  /** Optional creation timestamp so never-synced grace window matches Header/Overview. */
  createdAt?: Date | string | null;
  /** False while the workspace Files tab is hidden (`display: none`). */
  isActive?: boolean;
  /** Monotonic deep-link request so repeated citation clicks (same file or line) always focus and scroll. */
  fileRequest?: FileNavigationRequest | null;
}

const LARGE_FILE_BYTES = 200_000;
const LARGE_FILE_LINES = 5_000;
const MINIFIED_MAX_LINE_LENGTH = 2_000;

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

function encodeGitHubBlobUrl(
  githubUrl: string | undefined,
  filePath: string,
): string | null {
  return safeGitHubBlobUrl(githubUrl, filePath);
}

export default function CodeViewer({
  projectId,
  fill: _fill = "embedded",
  createdAt = null,
  isActive = true,
  fileRequest = null,
}: CodeViewerProps) {
  void _fill;
  const searchParams = useSearchParams();
  const router = useRouter();

  const [state, dispatch] = useReducer(viewerReducer, undefined, () =>
    initialViewerState(),
  );
  const [explicitOverview, setExplicitOverview] = useState(false);
  const [pendingNav, setPendingNav] = useState<{
    from: string | null;
    to: string | null;
  } | null>(null);

  // Track breakpoint reactively so mobile and desktop never mount duplicate
  // AskOutlinePanel or CodeSurface instances simultaneously.
  const [isDesktop, setIsDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Desktop collapsible panels vs mobile slide-over drawers.
  const [railOpen, setRailOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightPanelTab>("ask");
  const [pendingSearchFocus, setPendingSearchFocus] = useState(false);
  const [resyncNonce, setResyncNonce] = useState(0);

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
    nonce?: number;
  } | null>(null);
  const lineNonceRef = useRef(0);
  const handledFileRequestIdRef = useRef<number | null>(null);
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
    () => filesQuery.data?.files ?? [],
    [filesQuery.data],
  );
  const project = filesQuery.data?.project;
  const projectStatus = project?.status ?? "pending";
  const githubUrl = safeExternalUrl(project?.githubUrl) ?? undefined;
  const projectName = project?.projectName || "Repository";
  const cacheVersion = useMemo(() => {
    const syncStamp = project?.lastSyncedAt
      ? new Date(project.lastSyncedAt).getTime()
      : 0;
    return `${syncStamp}:${resyncNonce}`;
  }, [project?.lastSyncedAt, resyncNonce]);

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
  const deferredQuery = useDeferredValue(state.query);
  const matched = useMemo(
    () => filterViewerFiles(files, deferredQuery),
    [files, deferredQuery],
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

  // ─── Recents: hydrate once, then persist (including empty clears) ────────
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
    if (hydratedFor.current !== projectId) return;
    writeRecentPaths(projectId, state.recentPaths);
  }, [projectId, state.recentPaths]);

  // ─── URL Selection (auto-open single-file repos; multi-file shows overview) ─
  const requestedPath = normalizePath(searchParams?.get("file") ?? null);
  const rawLineParam = searchParams?.get("line") ?? null;
  const parsedLineRange = useMemo(
    () => parseLineParam(rawLineParam),
    [rawLineParam],
  );
  const autoSelectedPath = files.length === 1 ? (files[0]?.path ?? null) : null;
  const hasPendingNavForUrl =
    pendingNav !== null && pendingNav.from === requestedPath;
  const isMissingRequestedFile =
    !hasPendingNavForUrl &&
    !filesQuery.isLoading &&
    files.length > 0 &&
    requestedPath !== null &&
    !available.has(requestedPath);

  // Handle explicit deep-link requests from parent workspace (Overview / Risk
  // Analysis citations) even when targeting the same file or line again while
  // the Files tab was already mounted and hidden.
  useEffect(() => {
    if (!fileRequest || available.size === 0) return;
    if (handledFileRequestIdRef.current === fileRequest.id) return;
    handledFileRequestIdRef.current = fileRequest.id;
    const normalized = normalizePath(fileRequest.path);
    if (!normalized) return;

    setExplicitOverview(false);
    setPendingNav(null);

    if (available.has(normalized)) {
      dispatch({ type: "select-file", path: normalized, available });
    }
    if (fileRequest.line) {
      lineNonceRef.current += 1;
      setLineTarget({
        path: normalized,
        range: fileRequest.line,
        nonce: lineNonceRef.current,
      });
    } else {
      setLineTarget(null);
    }
    if (!isDesktopViewport()) setMobileRailOpen(false);
  }, [available, fileRequest]);

  // Sync URL `?file=` changes into reducer state on Back/Forward or client nav,
  // without clobbering in-flight UI selections before `router.replace` commits.
  const prevUrlSyncRef = useRef<{ path: string | null; hasFiles: boolean }>({
    path: null,
    hasFiles: false,
  });
  useEffect(() => {
    if (available.size === 0) return;
    const prev = prevUrlSyncRef.current;
    if (prev.hasFiles && prev.path === requestedPath) return;
    const wasInitialized = prev.hasFiles;
    prevUrlSyncRef.current = { path: requestedPath, hasFiles: true };
    setPendingNav(null);
    if (requestedPath && available.has(requestedPath)) {
      setExplicitOverview(false);
      dispatch({ type: "sync-url", path: requestedPath, available });
    } else if (requestedPath === null && wasInitialized) {
      dispatch({ type: "sync-url", path: null, available });
    }
  }, [available, requestedPath]);

  const selectedPath = useMemo(() => {
    if (pendingNav && pendingNav.from === requestedPath) {
      if (pendingNav.to === null) return null;
      if (available.has(pendingNav.to)) return pendingNav.to;
    }
    if (explicitOverview && !requestedPath) return null;
    if (isMissingRequestedFile) return null;
    return resolveActivePath({
      files: available,
      selectedPath: state.selectedPath,
      requestedPath,
      autoSelectedPath,
    });
  }, [
    autoSelectedPath,
    available,
    explicitOverview,
    isMissingRequestedFile,
    pendingNav,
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

  const contentQuery = useFileContentMeta(projectId, activeFile?.id, {
    cacheVersion,
  });
  const readmeQuery = useFileContentMeta(
    projectId,
    !activeFile && !isMissingRequestedFile ? readmeFile?.id : undefined,
    { cacheVersion },
  );
  const contentMeta = contentQuery.data;
  const content = contentMeta?.content ?? "";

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

  // Sync deep-linked `?line=` into amber highlight target, and clear it only
  // when the URL `?line=` param actually transitions back to absent (so a
  // stale/empty `?line=` on mount never wipes a fresh `fileRequest` target).
  const prevLineUrlRef = useRef<{
    path: string | null;
    rawLine: string | null;
    initialized: boolean;
  }>({ path: null, rawLine: null, initialized: false });
  useEffect(() => {
    const prevUrl = prevLineUrlRef.current;
    const urlChanged =
      prevUrl.path !== requestedPath || prevUrl.rawLine !== rawLineParam;
    prevLineUrlRef.current = {
      path: requestedPath,
      rawLine: rawLineParam,
      initialized: true,
    };

    if (!requestedPath) return;
    if (!parsedLineRange) {
      if (prevUrl.initialized && urlChanged && prevUrl.rawLine !== null) {
        setLineTarget((prev) =>
          prev && prev.path === requestedPath ? null : prev,
        );
      }
      return;
    }
    if (prevUrl.initialized && !urlChanged) return;
    setLineTarget((prev) => {
      if (
        prev &&
        prev.path === requestedPath &&
        prev.range.start === parsedLineRange.start &&
        prev.range.end === parsedLineRange.end
      ) {
        return prev;
      }
      lineNonceRef.current += 1;
      return {
        path: requestedPath,
        range: parsedLineRange,
        nonce: lineNonceRef.current,
      };
    });
  }, [requestedPath, rawLineParam, parsedLineRange]);

  const activeHighlightRange =
    lineTarget?.path === selectedPath ? lineTarget.range : null;
  const activeHighlightNonce =
    lineTarget?.path === selectedPath ? lineTarget.nonce : undefined;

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
      const target = qs
        ? `?${qs}`
        : typeof window !== "undefined"
          ? window.location.pathname
          : "";
      router.replace(target, { scroll: false });
    },
    [router, searchParams],
  );

  const selectFile = useCallback(
    (path: string, targetRange?: LineRange | null) => {
      if (!available.has(path)) return;
      setExplicitOverview(false);
      setPendingNav(path !== requestedPath ? { from: requestedPath, to: path } : null);
      dispatch({ type: "select-file", path, available });
      if (targetRange) {
        lineNonceRef.current += 1;
        setLineTarget({ path, range: targetRange, nonce: lineNonceRef.current });
      } else {
        setLineTarget(null);
      }
      replaceUrl(path, targetRange ?? null);
      if (!isDesktopViewport()) setMobileRailOpen(false);
    },
    [available, replaceUrl, requestedPath],
  );

  const openOverview = useCallback(() => {
    setExplicitOverview(true);
    setPendingNav(requestedPath !== null ? { from: requestedPath, to: null } : null);
    setLineTarget(null);
    replaceUrl(null, null);
  }, [replaceUrl, requestedPath]);

  const handleCloseTab = useCallback(
    (closedPath: string) => {
      const remaining = state.recentPaths.filter((p) => p !== closedPath);
      dispatch({ type: "close-recent", path: closedPath });
      if (remaining.length === 0) {
        writeRecentPaths(projectId, []);
      }
      if (selectedPath === closedPath) {
        const nextPath = remaining[0] ?? null;
        if (nextPath) {
          selectFile(nextPath);
        } else {
          openOverview();
        }
      }
    },
    [openOverview, projectId, selectFile, selectedPath, state.recentPaths],
  );

  const resyncMutation = useResyncProject(projectId);
  const triggerResync = useCallback(() => {
    resyncMutation.mutate(
      { projectId },
      {
        onSuccess: () => {
          toast.success("Re-sync started");
          setResyncNonce((n) => n + 1);
        },
        onError: (err) => {
          toast.error(err.message || "Could not re-sync repository");
        },
      },
    );
  }, [projectId, resyncMutation]);

  const facts: FileFacts | null = useMemo(() => {
    if (!activeFile) return null;
    return {
      lines: contentMeta?.lines ?? activeFile.lines ?? 0,
      bytes: contentMeta?.bytes ?? activeFile.bytes ?? 0,
      chunks: activeFile.chunkCount ?? 0,
      tokens: activeFile.tokenCount ?? 0,
      indexState: activeFile.indexState ?? "not-indexed",
      status: projectStatus,
    };
  }, [activeFile, contentMeta?.bytes, contentMeta?.lines, projectStatus]);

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

  const copyText = useCallback(async (value: string): Promise<boolean> => {
    try {
      if (!navigator.clipboard?.writeText) return false;
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      return false;
    }
  }, []);

  const copyPath = useCallback(() => {
    if (!activeFile) return;
    void copyText(activeFile.path).then((ok) =>
      ok ? toast.success("Path copied") : toast.error("Could not copy path"),
    );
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
      ).then((ok) =>
        ok ? toast.success("Link copied") : toast.error("Could not copy link"),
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

  const handleFindRisksSelection = useCallback(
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
        text: `Find potential risks in ${activeFile.path} (${label}). Treat these as AI suggestions to verify against the code: highlight bugs, edge cases, security issues, or unsafe assumptions with exact file and line citations.`,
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
      lineNonceRef.current += 1;
      setLineTarget({ path: activeFile.path, range, nonce: lineNonceRef.current });
      replaceUrl(activeFile.path, range);
    },
    [activeFile, replaceUrl],
  );

  // ─── Keyboard ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isActive) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.key === "Escape" && (mobileRailOpen || mobileRightOpen)) {
        event.preventDefault();
        setMobileRailOpen(false);
        setMobileRightOpen(false);
        return;
      }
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
            requestAnimationFrame(() => searchRef.current?.focus());
          } else {
            setMobileRailOpen(true);
            setPendingSearchFocus(true);
          }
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
  }, [isActive, mobileRailOpen, mobileRightOpen, toggleRail, toggleRight]);

  // Focus mobile explorer filter input after drawer mounts to avoid race.
  useEffect(() => {
    if (!pendingSearchFocus || !mobileRailOpen) return;
    const raf = requestAnimationFrame(() => {
      searchRef.current?.focus();
      setPendingSearchFocus(false);
    });
    return () => cancelAnimationFrame(raf);
  }, [mobileRailOpen, pendingSearchFocus]);

  const hasFiles = files.length > 0;
  const isIndexing =
    projectStatus === "processing" || projectStatus === "pending";
  const isFailed = projectStatus === "failed";
  const shownProgress = clampProgress(project?.progress ?? null);

  const now = useNow();

  const syncResolution = useMemo(() => {
    if (!project || isIndexing || isFailed || !now) return null;
    return resolveProjectSyncStatus({
      syncStatus: project.syncStatus,
      lastSyncedAt: project.lastSyncedAt,
      createdAt,
      lastSyncError: project.lastSyncError,
      now,
    });
  }, [createdAt, isFailed, isIndexing, now, project]);

  const isSyncFailed = syncResolution?.status === "failed";
  const isStaleRepo = Boolean(syncResolution?.isStale && !isSyncFailed);

  const isBinaryActive = Boolean(
    activeFile &&
      (contentMeta?.isBinary || (content && hasBinaryContent(content))),
  );
  const isTruncatedActive = Boolean(activeFile && contentMeta?.isTruncated);
  const isMinifiedActive = Boolean(
    activeFile &&
      !isBinaryActive &&
      (activeFile.isMinified ||
        isMinifiedPath(activeFile.path) ||
        (contentMeta?.maxLineLength ?? 0) > MINIFIED_MAX_LINE_LENGTH),
  );
  const isLargeActive = Boolean(
    activeFile &&
      !isBinaryActive &&
      (isMinifiedActive ||
        isTruncatedActive ||
        (activeFile.bytes ?? 0) > LARGE_FILE_BYTES ||
        (activeFile.lines ?? 0) > LARGE_FILE_LINES ||
        content.length > LARGE_FILE_BYTES),
  );
  const usePlainText =
    isLargeActive && forceHighlightPath !== activeFile?.path;
  const isEmptyFileActive = Boolean(
    activeFile &&
      !contentQuery.isLoading &&
      !contentQuery.isError &&
      !isBinaryActive &&
      content.length === 0,
  );

  const entryPointPaths = useMemo(
    () => entryPointCandidates(files, 4).map((candidate) => candidate.path),
    [files],
  );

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

  const renderRightPanel = (open: boolean) => (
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
              : summary.indexed === 0
                ? "No files are indexed yet. Re-sync the repository to ask questions."
                : null
      }
      activeTab={rightTab}
      onTabChange={setRightTab}
      onJumpToCitation={handleJumpToCitation}
      onJumpToLine={handleJumpToLine}
      onClose={toggleRight}
      isOpen={open}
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
          onResync={triggerResync}
        />
      );
    }
    if (isMissingRequestedFile && requestedPath) {
      const looksBinary = isBinaryExtension(requestedPath);
      const githubFileUrl = encodeGitHubBlobUrl(githubUrl, requestedPath);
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
          readmeContent={readmeQuery.data?.content ?? null}
          readmePath={readmeFile?.path ?? null}
          fileCount={files.length}
          totalBranches={project?.totalBranches ?? null}
          suggestions={entryPointPaths}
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
      const githubFileUrl = encodeGitHubBlobUrl(githubUrl, activeFile.path);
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
            {activeFile.path} · {formatBytes(contentMeta?.bytes ?? activeFile.bytes ?? 0)}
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
    if (isEmptyFileActive) {
      const githubFileUrl = encodeGitHubBlobUrl(githubUrl, activeFile.path);
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-8 text-center">
          <FileText
            className="text-muted-foreground/70 h-6 w-6"
            aria-hidden="true"
          />
          <p className="text-foreground text-sm font-medium">This file is empty</p>
          <p className="text-muted-foreground font-mono text-xs">
            {activeFile.path} · 0 bytes
          </p>
          {githubFileUrl && (
            <Button asChild variant="outline" size="sm" className="mt-1">
              <a href={githubFileUrl} target="_blank" rel="noopener noreferrer">
                View on GitHub
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Button>
          )}
        </div>
      );
    }
    const githubActiveUrl = encodeGitHubBlobUrl(githubUrl, activeFile.path);
    return (
      <>
        {isLargeActive && (
          <div className="border-border bg-muted/40 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">
              {isTruncatedActive
                ? `File exceeds 1 MB (${formatBytes(contentMeta?.bytes ?? activeFile.bytes ?? 0)}). Showing first 1 MB in plain text.`
                : isMinifiedActive
                  ? "Minified or very long-line file detected. Plain-text preview keeps scrolling fast."
                  : `Large file (${formatCount(facts?.lines ?? 0)} lines · ${formatBytes(facts?.bytes ?? content.length)}). ${
                      usePlainText
                        ? "Syntax highlighting is paused for fast scrolling."
                        : "Full syntax highlighting enabled."
                    }`}
            </span>
            <div className="flex items-center gap-3">
              {isTruncatedActive && githubActiveUrl && (
                <a
                  href={githubActiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground inline-flex items-center gap-1 font-medium underline decoration-border underline-offset-2 hover:decoration-foreground"
                >
                  Open full on GitHub
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              {!isTruncatedActive && (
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
              )}
            </div>
          </div>
        )}
        <CodeSurface
          content={content}
          language={activeFile.language || "text"}
          theme={theme}
          highlightRange={activeHighlightRange}
          highlightNonce={activeHighlightNonce}
          isActive={isActive}
          lineCount={facts?.lines ?? 0}
          wrap={wrap}
          plainText={usePlainText}
          findOpen={findOpen}
          onCloseFind={() => setFindOpen(false)}
          selectedRange={selectedRange}
          onSelectRange={setSelectedRange}
          onExplainSelection={handleExplainSelection}
          onFindRisksSelection={handleFindRisksSelection}
          onCopyLinkToRange={copyLink}
        />
      </>
    );
  };

  return (
    <TooltipProvider delayDuration={200}>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.16 }}>
        <div className="code-view-surface bg-background flex min-h-0 w-full flex-1 flex-col overflow-hidden">
          {/* ─── Shared workspace status / error banners (single mount) ── */}
          {isIndexing && hasFiles && (
            <div
              role="status"
              className="border-border bg-muted/50 flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-xs whitespace-nowrap"
            >
              <Loader2
                className="text-foreground h-3.5 w-3.5 shrink-0 motion-safe:animate-spin"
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

          {isStaleRepo && hasFiles && syncResolution && (
            <div
              role="status"
              className="border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
            >
              <span className="text-gv-amber min-w-0 truncate">
                Repository files may be out of date — re-sync to refresh code and AI context.
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                disabled={resyncMutation.isPending}
                onClick={triggerResync}
              >
                <RefreshCw
                  className={cn(
                    "h-3 w-3",
                    resyncMutation.isPending && "motion-safe:animate-spin",
                  )}
                  aria-hidden="true"
                />
                Re-sync
              </Button>
            </div>
          )}

          {(isFailed || isSyncFailed) && (
            <div
              role="alert"
              className="border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
            >
              <span className="text-gv-ember flex min-w-0 items-center gap-1.5">
                <AlertTriangle
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">
                  {isFailed
                    ? project?.embeddingError ||
                      project?.lastSyncError ||
                      "Repository indexing failed."
                    : `${syncResolution?.label ?? "Sync failed"}${syncResolution?.error ? ` — ${syncResolution.error}` : ""}`}
                </span>
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                disabled={resyncMutation.isPending}
                onClick={triggerResync}
              >
                <RefreshCw
                  className={cn(
                    "h-3 w-3",
                    resyncMutation.isPending && "motion-safe:animate-spin",
                  )}
                  aria-hidden="true"
                />
                Re-sync
              </Button>
            </div>
          )}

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
                  <ExplorerRail
                    {...railProps}
                    searchRef={isDesktop ? searchRef : undefined}
                  />
                </aside>
              </ResizablePanel>

              <ResizableHandle />

              <ResizablePanel id="center" minSize="35%" className="bg-background">
                <section
                  aria-label="Code"
                  className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
                >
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
                          {!railOpen && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPaletteOpen(true)}
                              aria-label="Quick open file (Cmd+P or Ctrl+P)"
                              title="Quick open (⌘P / Ctrl+P)"
                              className="text-muted-foreground hover:text-foreground h-7 gap-1.5 px-2 text-xs"
                            >
                              <Search className="h-3.5 w-3.5" aria-hidden="true" />
                              Quick open
                              <kbd className="border-border bg-muted rounded border px-1 font-mono text-[10px]">
                                ⌘P
                              </kbd>
                            </Button>
                          )}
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
                    {isDesktop ? centerBody() : null}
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
                  {isDesktop && rightOpen ? renderRightPanel(true) : null}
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
              <Button
                variant="ghost"
                size="icon"
                aria-label="Quick open file"
                onClick={() => setPaletteOpen(true)}
                className="text-muted-foreground hover:text-foreground h-7 w-7 shrink-0"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              {activeFile && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Find in file"
                    aria-pressed={findOpen}
                    onClick={() => setFindOpen((f) => !f)}
                    className={cn(
                      "text-muted-foreground hover:text-foreground h-7 w-7 shrink-0",
                      findOpen && "bg-accent text-foreground",
                    )}
                  >
                    <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Copy file contents"
                    onClick={() => {
                      void copyText(content).then((ok) =>
                        ok
                          ? toast.success("File contents copied")
                          : toast.error("Could not copy to clipboard"),
                      );
                    }}
                    className="text-muted-foreground hover:text-foreground hidden h-7 w-7 shrink-0 sm:inline-flex"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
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
                  {githubUrl && (
                    <a
                      href={encodeGitHubBlobUrl(githubUrl, activeFile.path) ?? githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open file on GitHub"
                      className="text-muted-foreground hover:text-foreground hover:bg-accent hidden h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors sm:inline-flex"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </>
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

            <div className="flex min-h-0 flex-1 flex-col">
              {!isDesktop ? centerBody() : null}
            </div>
          </div>

          {hasFiles && (
            <InstrumentStrip
              strip={strip}
              summary={summary}
              language={activeFile?.language ?? null}
              fileLines={contentMeta?.lines ?? activeFile?.lines ?? null}
              fileBytes={contentMeta?.bytes ?? activeFile?.bytes ?? null}
              totalBranches={project?.totalBranches ?? null}
              progress={project?.progress ?? null}
              status={projectStatus}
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
                  role="dialog"
                  aria-modal="true"
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Project files"
                  className="border-border bg-card fixed inset-y-0 start-0 z-50 w-72 max-w-[85vw] overflow-hidden border-e lg:hidden"
                >
                  <ExplorerRail
                    {...railProps}
                    searchRef={!isDesktop ? searchRef : undefined}
                  />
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
                  role="dialog"
                  aria-modal="true"
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Ask and Outline"
                  className="border-border bg-card fixed inset-y-0 end-0 z-50 w-80 max-w-[90vw] overflow-hidden border-s lg:hidden"
                >
                  {!isDesktop && mobileRightOpen ? renderRightPanel(true) : null}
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
          activeFilePath={activeFile?.path ?? null}
          selectedRange={selectedRange}
          canAsk={
            !isIndexing &&
            !isFailed &&
            (activeFile
              ? indexDescription?.askDisabledReason == null
              : summary.indexed > 0)
          }
        />
        <ShortcutSheet open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      </MotionConfig>
    </TooltipProvider>
  );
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
          <div className="bg-muted h-4 w-8 rounded motion-safe:animate-pulse" />
          <div
            className="bg-muted/60 h-4 rounded motion-safe:animate-pulse"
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
          <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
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
            className={cn("h-3.5 w-3.5", isSyncing && "motion-safe:animate-spin")}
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
