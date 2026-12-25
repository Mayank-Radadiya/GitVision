"use client";

/**
 * Code Viewer — Repository Hub (/code-viewer)
 *
 * Quiet, dense repository directory using lightweight `CodeViewerRepoItem[]`:
 * - Search (with clear button & `/` focus shortcut), status filter, language
 *   filter, sort (Recent / Name / Files), and List / Grid toggle
 * - Cross-repo "Recently viewed files" jump strip
 * - Hydration-safe relative timestamps
 * - Whole row/card opens `/code-viewer/[id]`; secondary links: Overview,
 *   Re-sync, and Open on GitHub
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronRight,
  Clock,
  Code,
  ExternalLink,
  FileCode2,
  GitBranch,
  LayoutGrid,
  LayoutDashboard,
  List,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/src/lib/trpc/client";
import type { CodeViewerRepoItem } from "@/src/features/dashboard/server/router/services/projectService";
import {
  clearFileContentMetaCache,
  useCodeViewerRepos,
} from "@/src/features/projects/hooks/use-project";
import type { IndexingStatus } from "@/src/lib/indexing-status";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/lib/utils";
import { formatCount, formatRelativeShort } from "@/shared/lib/format";
import {
  readGlobalRecentFiles,
  type GlobalRecentFile,
} from "./project-view/code-viewer/recent-repos";

type SortMode = "recent" | "name" | "files";
type StatusFilter = "all" | "ready" | "syncing" | "attention";
type ViewMode = "list" | "grid";

interface StatusPresentation {
  label: string;
  dotClass: string;
  badgeClass: string;
}

const STATUS_FILTER_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ready", label: "Ready" },
  { id: "syncing", label: "Syncing" },
  { id: "attention", label: "Attention" },
];

function getStatus(status: IndexingStatus): StatusPresentation {
  switch (status) {
    case "completed":
      return {
        label: "AI ready",
        dotClass: "bg-[var(--cv-ok)]",
        badgeClass:
          "border-[var(--cv-ok)]/25 bg-[var(--cv-ok)]/10 text-[var(--cv-ok)]",
      };
    case "processing":
      return {
        label: "Syncing",
        dotClass: "bg-[var(--cv-warn)] animate-pulse",
        badgeClass:
          "border-[var(--cv-warn)]/25 bg-[var(--cv-warn)]/10 text-[var(--cv-warn)]",
      };
    case "pending":
      return {
        label: "Queued",
        dotClass: "bg-[var(--cv-warn)]",
        badgeClass:
          "border-[var(--cv-warn)]/25 bg-[var(--cv-warn)]/10 text-[var(--cv-warn)]",
      };
    case "partial":
      return {
        label: "Partial",
        dotClass: "bg-[var(--cv-warn)]",
        badgeClass:
          "border-[var(--cv-warn)]/25 bg-[var(--cv-warn)]/10 text-[var(--cv-warn)]",
      };
    case "failed":
      return {
        label: "Failed",
        dotClass: "bg-[var(--cv-bad)]",
        badgeClass:
          "border-[var(--cv-bad)]/25 bg-[var(--cv-bad)]/10 text-[var(--cv-bad)]",
      };
  }
}

function matchesStatusFilter(
  status: IndexingStatus,
  filter: StatusFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "ready":
      return status === "completed";
    case "syncing":
      return status === "pending" || status === "processing";
    case "attention":
      return status === "partial" || status === "failed";
  }
}

function repoSlugOf(githubUrl: string): string {
  return githubUrl
    .replace(/^https?:\/\/(www\.)?github\.com\//, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
}

function fileCountOf(project: CodeViewerRepoItem): number {
  return Math.max(project.totalFileCount, project.totalFiles, 0);
}

function CodeViewerProjectGrid() {
  const utils = trpc.useUtils();
  const { data, isLoading, isError, refetch } = useCodeViewerRepos();
  const projects = useMemo<CodeViewerRepoItem[]>(() => data ?? [], [data]);
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("recent");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [languageFilter, setLanguageFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [activeIndex, setActiveIndex] = useState(0);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<GlobalRecentFile[]>([]);
  const [mounted, setMounted] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    setRecentFiles(readGlobalRecentFiles());
  }, []);

  // `/` focuses repository search from anywhere outside inputs.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "/") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const resyncMutation = trpc.project.resync.useMutation({
    onSuccess: (_data, variables) => {
      clearFileContentMetaCache(variables.projectId);
      toast.success("Re-sync started");
      void utils.project.getCodeViewerRepos.invalidate();
    },
    onError: (err) => {
      toast.error(err.message || "Could not re-sync repository");
    },
    onSettled: () => {
      setSyncingId(null);
    },
  });

  const handleResync = useCallback(
    (event: React.MouseEvent, projectId: string) => {
      event.preventDefault();
      event.stopPropagation();
      if (syncingId) return;
      setSyncingId(projectId);
      resyncMutation.mutate({ projectId });
    },
    [resyncMutation, syncingId],
  );

  const availableLanguages = useMemo(() => {
    const names = new Set<string>();
    for (const p of projects) {
      if (p.primaryLanguage?.name) names.add(p.primaryLanguage.name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: projects.length,
      ready: 0,
      syncing: 0,
      attention: 0,
    };
    for (const p of projects) {
      if (matchesStatusFilter(p.embeddingStatus, "ready")) counts.ready += 1;
      if (matchesStatusFilter(p.embeddingStatus, "syncing"))
        counts.syncing += 1;
      if (matchesStatusFilter(p.embeddingStatus, "attention")) {
        counts.attention += 1;
      }
    }
    return counts;
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const matches = projects.filter((p) => {
      if (!matchesStatusFilter(p.embeddingStatus, statusFilter)) return false;
      if (
        languageFilter !== "all" &&
        p.primaryLanguage?.name !== languageFilter
      ) {
        return false;
      }
      if (!q) return true;
      const slug = repoSlugOf(p.githubUrl).toLowerCase();
      return (
        p.projectName.toLowerCase().includes(q) ||
        slug.includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
      );
    });

    matches.sort((a, b) => {
      if (sort === "name") return a.projectName.localeCompare(b.projectName);
      if (sort === "files") return fileCountOf(b) - fileCountOf(a);
      const aTime = a.lastSyncedAt ? new Date(a.lastSyncedAt).getTime() : 0;
      const bTime = b.lastSyncedAt ? new Date(b.lastSyncedAt).getTime() : 0;
      return bTime - aTime;
    });
    return matches;
  }, [projects, query, statusFilter, languageFilter, sort]);

  const rowLinks = useCallback(() => {
    return Array.from(
      containerRef.current?.querySelectorAll<HTMLAnchorElement>(
        "a[data-row-link]",
      ) ?? [],
    );
  }, []);

  const focusRow = useCallback(
    (index: number) => {
      const links = rowLinks();
      if (links.length === 0) return;
      const clamped = Math.max(0, Math.min(index, links.length - 1));
      setActiveIndex(clamped);
      links[clamped]?.focus();
    },
    [rowLinks],
  );

  const handleRowKeyDown = useCallback(
    (event: React.KeyboardEvent, index: number) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        focusRow(index + 1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (index === 0) {
          inputRef.current?.focus();
        } else {
          focusRow(index - 1);
        }
      }
    },
    [focusRow],
  );

  const visibleRecentFiles = useMemo(() => {
    if (projects.length === 0) return [];
    const validIds = new Set(projects.map((p) => p.id));
    return recentFiles
      .filter((item) => validIds.has(item.projectId))
      .slice(0, 6);
  }, [projects, recentFiles]);

  const formatSyncLabel = (value: Date | null): string => {
    if (!value) return "Never synced";
    if (!mounted) return "Synced";
    return formatRelativeShort(value);
  };

  const hasActiveFilters =
    query.trim().length > 0 ||
    statusFilter !== "all" ||
    languageFilter !== "all";

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setLanguageFilter("all");
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  const pageHeader = (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="bg-muted border-border text-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
          <Code className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-foreground text-xl font-semibold tracking-tight">
            Code Viewer
          </h1>
          <p className="text-muted-foreground text-sm">
            Browse repository source files and jump straight to AI-cited lines
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {!isLoading && projects.length > 0 && (
          <span className="text-muted-foreground hidden shrink-0 font-mono text-xs whitespace-nowrap tabular-nums sm:inline">
            {projects.length}{" "}
            {projects.length === 1 ? "repository" : "repositories"}
          </span>
        )}
        <Button asChild size="sm" className="gap-1.5">
          <Link href="/create-project">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add repo
          </Link>
        </Button>
      </div>
    </header>
  );

  if (isLoading) {
    return (
      <div className="code-view-surface min-h-(--app-viewport-height) antialiased">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
          {pageHeader}
          <Skeleton className="h-9 w-full rounded-lg" />
          <div className="border-border bg-card divide-border/70 divide-y overflow-hidden rounded-xl border">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3.5 px-4 py-3.5">
                <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-full max-w-44" />
                  <Skeleton className="h-3 w-full max-w-72" />
                </div>
                <Skeleton className="hidden h-4 w-24 sm:block" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError && projects.length === 0) {
    return (
      <div className="code-view-surface min-h-(--app-viewport-height)">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
          {pageHeader}
          <section
            role="alert"
            className="border-border bg-card rounded-xl border px-5 py-10 text-center"
          >
            <h2 className="text-foreground text-base font-semibold">
              Could not load repositories
            </h2>
            <p className="text-muted-foreground mx-auto mt-2 max-w-sm text-sm">
              Your repositories could not be loaded. Check your connection and
              try again.
            </p>
            <Button className="mt-5" onClick={() => void refetch()}>
              Try again
            </Button>
          </section>
        </div>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="code-view-surface min-h-(--app-viewport-height) antialiased">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
          {pageHeader}

          <div className="border-border bg-card flex min-h-[48vh] flex-col items-center justify-center rounded-xl border px-6 text-center">
            <div className="border-border bg-muted mb-3 flex h-11 w-11 items-center justify-center rounded-xl border">
              <Code
                className="text-muted-foreground h-5 w-5"
                aria-hidden="true"
              />
            </div>
            <h2 className="text-foreground text-base font-medium">
              No repositories yet
            </h2>
            <p className="text-muted-foreground mt-1 mb-5 max-w-sm text-sm">
              Connect a GitHub repository to browse its source tree, syntax
              highlighted code, and line citations.
            </p>
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/create-project">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add repo
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="code-view-surface min-h-(--app-viewport-height) antialiased">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
          {pageHeader}

          {isError && (
            <div
              role="alert"
              className="border-border bg-muted flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
            >
              <p>
                Could not refresh repositories. Showing your last loaded list.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void refetch()}
              >
                Retry
              </Button>
            </div>
          )}

          {/* ─── Recently viewed files ───────────────────────────────────── */}
          {visibleRecentFiles.length > 0 && (
            <section aria-label="Recently viewed files" className="space-y-2">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Recently viewed files</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {visibleRecentFiles.map((item) => {
                  const fileName = item.path.split("/").pop() ?? item.path;
                  return (
                    <Link
                      key={`${item.projectId}:${item.path}`}
                      href={`/code-viewer/${item.projectId}?file=${encodeURIComponent(item.path)}`}
                      className="border-border bg-card hover:bg-accent/60 group focus-visible:ring-ring flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors duration-150 outline-none hover:border-[var(--cv-accent-border)] focus-visible:ring-2"
                    >
                      <FileCode2
                        className="text-muted-foreground group-hover:text-foreground h-4 w-4 shrink-0 transition-colors duration-150"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="text-foreground block truncate font-mono text-xs font-medium">
                          {fileName}
                        </span>
                        <span className="text-muted-foreground block truncate text-[11px]">
                          {item.projectName} · {item.path.replace(/^\/+/, "")}
                        </span>
                      </span>
                      <ChevronRight
                        className="text-muted-foreground/50 group-hover:text-muted-foreground h-3.5 w-3.5 shrink-0 transition-colors duration-150"
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* ─── Toolbar: search, status filter, language, sort, view ────── */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  ref={inputRef}
                  aria-label="Search repositories"
                  placeholder="Search repositories or owner/repo…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setQuery("");
                      setActiveIndex(0);
                    } else if (event.key === "ArrowDown") {
                      event.preventDefault();
                      focusRow(0);
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      focusRow(filtered.length - 1);
                    } else if (event.key === "Enter") {
                      const target =
                        filtered[Math.min(activeIndex, filtered.length - 1)];
                      if (target) router.push(`/code-viewer/${target.id}`);
                    }
                  }}
                  className="bg-card border-border h-9 pr-14 pl-8 text-sm"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      setActiveIndex(0);
                      inputRef.current?.focus();
                    }}
                    className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded transition-colors outline-none focus-visible:ring-1"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="border-border bg-muted text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex"
                  >
                    /
                  </kbd>
                )}
              </div>

              {availableLanguages.length > 0 && (
                <Select
                  value={languageFilter}
                  onValueChange={setLanguageFilter}
                >
                  <SelectTrigger
                    aria-label="Filter by language"
                    className="bg-card border-border h-9 w-[145px] text-xs"
                  >
                    <SelectValue placeholder="All languages" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All languages</SelectItem>
                    {availableLanguages.map((lang) => (
                      <SelectItem key={lang} value={lang}>
                        {lang}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Select
                value={sort}
                onValueChange={(v) => setSort(v as SortMode)}
              >
                <SelectTrigger
                  aria-label="Sort repositories"
                  className="bg-card border-border h-9 w-[130px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Last synced</SelectItem>
                  <SelectItem value="name">Name</SelectItem>
                  <SelectItem value="files">Most files</SelectItem>
                </SelectContent>
              </Select>

              <div
                role="group"
                aria-label="Layout view"
                className="border-border bg-card inline-flex h-9 shrink-0 items-center rounded-md border p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "list"}
                  aria-label="List view"
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "focus-visible:ring-ring flex h-full cursor-pointer items-center rounded-[4px] px-2 transition-colors duration-150 outline-none focus-visible:ring-1",
                    viewMode === "list"
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "grid"}
                  aria-label="Grid view"
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "focus-visible:ring-ring flex h-full cursor-pointer items-center rounded-[4px] px-2 transition-colors duration-150 outline-none focus-visible:ring-1",
                    viewMode === "grid"
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              role="group"
              aria-label="Filter by indexing status"
              className="flex flex-wrap items-center gap-1.5"
            >
              {STATUS_FILTER_OPTIONS.map((option) => {
                const isActive = statusFilter === option.id;
                const count = statusCounts[option.id];
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setStatusFilter(option.id);
                      setActiveIndex(0);
                    }}
                    className={cn(
                      "focus-visible:ring-ring inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors duration-150 outline-none focus-visible:ring-2",
                      isActive
                        ? "text-foreground border-[var(--cv-accent-border)] bg-[var(--cv-accent-soft)] font-medium"
                        : "border-border bg-card text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                  >
                    <span>{option.label}</span>
                    <span className="font-mono text-[10px] tabular-nums opacity-80">
                      {count}
                    </span>
                  </button>
                );
              })}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-muted-foreground hover:text-foreground ml-1 cursor-pointer text-xs underline underline-offset-2 transition-colors duration-150"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* ─── No matching results ────────────────────────────────────── */}
          {filtered.length === 0 ? (
            <div className="border-border bg-card rounded-xl border py-12 text-center">
              <p className="text-foreground text-sm font-medium">
                No matching repositories
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {query.trim()
                  ? `Nothing matched “${query.trim()}”.`
                  : "No repositories match the selected filters."}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4 text-xs"
                onClick={clearFilters}
              >
                Clear search
              </Button>
            </div>
          ) : viewMode === "list" ? (
            /* ─── List View ─────────────────────────────────────────────── */
            <div ref={containerRef}>
              <ul className="border-border bg-card divide-border/70 divide-y overflow-hidden rounded-xl border">
                {filtered.map((project, index) => {
                  const total = fileCountOf(project);
                  const lang = project.primaryLanguage;
                  const status = getStatus(project.embeddingStatus);
                  const slug = repoSlugOf(project.githubUrl);
                  const recency = formatSyncLabel(project.lastSyncedAt);
                  const isSyncing = syncingId === project.id;

                  return (
                    <li
                      key={project.id}
                      className="group relative flex items-center"
                    >
                      <Link
                        href={`/code-viewer/${project.id}`}
                        data-row-link
                        onKeyDown={(e) => handleRowKeyDown(e, index)}
                        className="hover:bg-accent/50 focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3.5 px-4 py-3 pr-28 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset"
                      >
                        <span
                          aria-hidden="true"
                          className="bg-muted border-border text-foreground/85 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold"
                        >
                          {project.projectName.charAt(0).toUpperCase()}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-foreground truncate text-sm font-medium">
                              {project.projectName}
                            </span>{" "}
                            <span className="text-muted-foreground hidden truncate font-mono text-[11px] sm:inline">
                              {slug}
                            </span>{" "}
                            <span
                              className={cn(
                                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap",
                                status.badgeClass,
                              )}
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  status.dotClass,
                                )}
                                aria-hidden="true"
                              />
                              {status.label}
                            </span>
                          </span>{" "}
                          {project.description ? (
                            <span className="text-muted-foreground mt-0.5 block truncate text-xs">
                              <span className="font-mono sm:hidden">
                                {slug}
                              </span>
                              <span className="hidden sm:inline">
                                {project.description}
                              </span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground mt-0.5 block truncate font-mono text-xs sm:hidden">
                              {slug}
                            </span>
                          )}{" "}
                        </span>

                        <span className="text-muted-foreground hidden shrink-0 items-center gap-4 text-xs whitespace-nowrap md:flex">
                          {lang ? (
                            <span className="inline-flex w-24 items-center gap-1.5 truncate">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full opacity-90"
                                style={{
                                  backgroundColor: lang.color || "#64748b",
                                }}
                              />
                              <span className="truncate">{lang.name}</span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground/50 w-24">
                              —
                            </span>
                          )}{" "}
                          <span
                            className="w-20 text-right font-mono tabular-nums"
                            title={`${formatCount(project.indexedFileCount)} searchable of ${formatCount(total)} files`}
                          >
                            {formatCount(total)} files
                          </span>{" "}
                          <span
                            className="inline-flex w-10 items-center justify-end gap-1 font-mono tabular-nums"
                            title={`${project.totalBranches ?? 0} branches`}
                          >
                            <GitBranch
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            {formatCount(project.totalBranches ?? 0)}
                          </span>{" "}
                          <span
                            className="w-20 text-right font-mono tabular-nums"
                            title={
                              project.lastSyncedAt && mounted
                                ? `Last synced ${new Date(project.lastSyncedAt).toLocaleString()}`
                                : "Never synced"
                            }
                          >
                            {recency}
                          </span>
                        </span>
                      </Link>

                      {/* Secondary actions */}
                      <div className="absolute right-2 flex items-center gap-0.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Link
                              href={`/dashboard/user-project/${project.id}`}
                              aria-label={`Open ${project.projectName} overview`}
                              className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 outline-none focus-visible:ring-1"
                            >
                              <LayoutDashboard
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </TooltipTrigger>
                          <TooltipContent>Overview</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-foreground h-7 w-7"
                              aria-label={`Re-sync ${project.projectName}`}
                              disabled={isSyncing}
                              onClick={(e) => handleResync(e, project.id)}
                            >
                              <RefreshCw
                                className={cn(
                                  "h-3.5 w-3.5",
                                  isSyncing && "animate-spin",
                                )}
                                aria-hidden="true"
                              />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Re-sync</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <a
                              href={project.githubUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${project.projectName} on GitHub`}
                              className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 outline-none focus-visible:ring-1"
                            >
                              <ExternalLink
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </a>
                          </TooltipTrigger>
                          <TooltipContent>Open on GitHub</TooltipContent>
                        </Tooltip>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            /* ─── Grid View ─────────────────────────────────────────────── */
            <div
              ref={containerRef}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              {filtered.map((project, index) => {
                const total = fileCountOf(project);
                const lang = project.primaryLanguage;
                const status = getStatus(project.embeddingStatus);
                const slug = repoSlugOf(project.githubUrl);
                const recency = formatSyncLabel(project.lastSyncedAt);
                const isSyncing = syncingId === project.id;

                return (
                  <div
                    key={project.id}
                    className="border-border bg-card group relative flex flex-col rounded-xl border transition-colors duration-150 hover:border-[var(--cv-accent-border)]"
                  >
                    <Link
                      href={`/code-viewer/${project.id}`}
                      data-row-link
                      onKeyDown={(e) => handleRowKeyDown(e, index)}
                      className="focus-visible:ring-ring flex flex-1 flex-col rounded-t-xl p-4 outline-none focus-visible:ring-2 focus-visible:ring-inset"
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="bg-muted border-border text-foreground/85 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold"
                        >
                          {project.projectName.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h2 className="text-foreground truncate text-sm font-medium">
                              {project.projectName}
                            </h2>
                            <span
                              className={cn(
                                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap",
                                status.badgeClass,
                              )}
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  status.dotClass,
                                )}
                                aria-hidden="true"
                              />
                              {status.label}
                            </span>
                          </div>
                          <p className="text-muted-foreground mt-0.5 truncate font-mono text-[11px]">
                            {slug}
                          </p>
                        </div>
                      </div>

                      {project.description && (
                        <p className="text-muted-foreground mt-3 line-clamp-2 text-xs leading-relaxed">
                          {project.description}
                        </p>
                      )}

                      <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-[11px] whitespace-nowrap">
                        {lang && (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full opacity-90"
                              style={{
                                backgroundColor: lang.color || "#64748b",
                              }}
                            />
                            {lang.name}
                          </span>
                        )}
                        <span className="font-mono tabular-nums">
                          {formatCount(total)} files
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <GitBranch className="h-3 w-3" aria-hidden="true" />
                          {formatCount(project.totalBranches ?? 0)}
                        </span>
                        <span
                          className="ml-auto font-mono tabular-nums"
                          title={
                            project.lastSyncedAt && mounted
                              ? `Last synced ${new Date(project.lastSyncedAt).toLocaleString()}`
                              : "Never synced"
                          }
                        >
                          {recency}
                        </span>
                      </div>
                    </Link>

                    <div className="border-border/70 flex items-center justify-between gap-1 border-t px-2 py-1.5">
                      <Link
                        href={`/dashboard/user-project/${project.id}`}
                        className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] transition-colors duration-150 outline-none focus-visible:ring-1"
                      >
                        <LayoutDashboard
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                        Overview
                      </Link>
                      <div className="flex items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-foreground h-7 gap-1 px-2 text-[11px]"
                          disabled={isSyncing}
                          onClick={(e) => handleResync(e, project.id)}
                        >
                          <RefreshCw
                            className={cn(
                              "h-3 w-3",
                              isSyncing && "animate-spin",
                            )}
                            aria-hidden="true"
                          />
                          Re-sync
                        </Button>
                        <a
                          href={project.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] transition-colors duration-150 outline-none focus-visible:ring-1"
                        >
                          <ExternalLink
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          GitHub
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

export default memo(CodeViewerProjectGrid);
