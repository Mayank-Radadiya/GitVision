"use client";

/**
 * Code Viewer — Repository Picker (/code-viewer)
 *
 * Quiet, dense repository directory using real project data:
 * - Search, sort (Recent / Name / Files), language filter, Grid / List toggle
 * - Cross-repo "Recently viewed files" jump strip
 * - Whole row/card opens the repo; secondary actions: Re-sync, Open on GitHub
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronRight,
  Code,
  ExternalLink,
  FileCode2,
  GitBranch,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Clock,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/src/lib/trpc/client";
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
import type { LanguageEntry, RepoBriefing } from "@/db/schema";
import {
  readGlobalRecentFiles,
  type GlobalRecentFile,
} from "./project-view/code-viewer/recent-repos";

type ProjectRow = {
  id: string;
  projectName: string;
  githubUrl: string;
  totalFiles: number;
  totalBranches: number;
  languages: LanguageEntry[] | null;
  briefing: RepoBriefing | null;
  embeddingStatus: string | null;
  indexedFileCount: number;
  totalFileCount: number;
  lastSyncedAt: Date | null;
  createdAt: Date;
};

type SortMode = "recent" | "name" | "files";
type ViewMode = "list" | "grid";

interface StatusPresentation {
  label: string;
  dotClass: string;
  textClass: string;
}

function getStatus(project: ProjectRow): StatusPresentation {
  switch (project.embeddingStatus) {
    case "ready":
      return {
        label: "Ready",
        dotClass: "bg-emerald-500/80",
        textClass: "text-muted-foreground",
      };
    case "processing":
    case "pending":
      return {
        label: "Indexing…",
        dotClass: "bg-[var(--cv-cited)]",
        textClass: "text-muted-foreground",
      };
    case "partial":
      return {
        label: "Partial",
        dotClass: "bg-[var(--cv-cited)]",
        textClass: "text-muted-foreground",
      };
    case "failed":
      return {
        label: "Failed",
        dotClass: "bg-rose-500/85",
        textClass: "text-rose-600 dark:text-rose-400",
      };
    default:
      return {
        label: "Pending",
        dotClass: "bg-muted-foreground/50",
        textClass: "text-muted-foreground",
      };
  }
}

function repoPathOf(githubUrl: string): string {
  return githubUrl.replace(/^https?:\/\/(www\.)?github\.com\//, "");
}

function mainLanguage(languages: LanguageEntry[] | null): LanguageEntry | null {
  if (!languages || languages.length === 0) return null;
  return [...languages].sort((a, b) => b.size - a.size)[0] ?? null;
}

function fileCountOf(project: ProjectRow): number {
  return Math.max(project.totalFileCount, project.totalFiles, 0);
}

function CodeViewerProjectGrid() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.project.getAll.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
  });
  const projects = useMemo(() => (data ?? []) as ProjectRow[], [data]);
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("recent");
  const [languageFilter, setLanguageFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [activeIndex, setActiveIndex] = useState(0);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<GlobalRecentFile[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setRecentFiles(readGlobalRecentFiles());
  }, []);

  const resyncMutation = trpc.project.resync.useMutation({
    onSuccess: () => {
      toast.success("Re-sync started");
      void utils.project.getAll.invalidate();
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

  // Unique main languages across all repos for the filter control.
  const availableLanguages = useMemo(() => {
    const names = new Set<string>();
    for (const p of projects) {
      const lang = mainLanguage(p.languages);
      if (lang?.name) names.add(lang.name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const matches = projects.filter((p) => {
      if (languageFilter !== "all") {
        const lang = mainLanguage(p.languages);
        if (lang?.name !== languageFilter) return false;
      }
      if (!q) return true;
      return (
        p.projectName.toLowerCase().includes(q) ||
        p.githubUrl.toLowerCase().includes(q) ||
        (p.briefing?.description ?? "").toLowerCase().includes(q)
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
  }, [projects, query, sort, languageFilter]);

  const focusRow = useCallback((index: number) => {
    const maxIndex = Math.max(0, (listRef.current?.childElementCount ?? 1) - 1);
    const clamped = Math.max(0, Math.min(index, maxIndex));
    setActiveIndex(clamped);
    const link = listRef.current?.querySelectorAll("a[data-row-link]")[clamped];
    (link as HTMLElement | undefined)?.focus();
  }, []);

  const visibleRecentFiles = useMemo(() => {
    if (projects.length === 0) return [];
    const validIds = new Set(projects.map((p) => p.id));
    return recentFiles.filter((item) => validIds.has(item.projectId)).slice(0, 6);
  }, [projects, recentFiles]);

  const pageHeader = (
    <header className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="bg-muted border-border text-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
          <Code className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-foreground text-xl font-semibold tracking-tight">
            Code Viewer
          </h1>
          <p className="text-muted-foreground text-sm">
            Jump to a repository and browse its source
          </p>
        </div>
      </div>
      {!isLoading && projects.length > 0 && (
        <span className="text-muted-foreground shrink-0 font-mono text-xs whitespace-nowrap tabular-nums">
          {projects.length} {projects.length === 1 ? "repository" : "repositories"}
        </span>
      )}
    </header>
  );

  if (isLoading) {
    return (
      <div className="code-view-surface antialiased min-h-[100dvh]">
        <div className="mx-auto max-w-5xl space-y-5 px-6 py-10">
          {pageHeader}
          <Skeleton className="h-9 w-full rounded-lg" />
          <div className="border-border divide-border divide-y rounded-xl border">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3.5 px-4 py-3.5">
                <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64" />
                </div>
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="code-view-surface antialiased min-h-[100dvh]">
        <div className="mx-auto max-w-5xl space-y-6 px-6 py-10">
          {pageHeader}
          <div className="border-border bg-card flex min-h-[48vh] flex-col items-center justify-center rounded-xl border px-6 text-center">
            <Code
              className="text-muted-foreground mb-3 h-7 w-7"
              aria-hidden="true"
            />
            <h2 className="text-foreground text-base font-medium">
              No repositories yet
            </h2>
            <p className="text-muted-foreground mt-1 mb-5 max-w-sm text-sm">
              Connect a GitHub repository to browse its source code and ask
              questions with line citations.
            </p>
            <Button asChild size="sm">
              <Link href="/create-project">
                Add repository
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="code-view-surface antialiased min-h-[100dvh]">
        <div className="mx-auto max-w-5xl space-y-6 px-6 py-10">
          {pageHeader}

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
                      className="border-border bg-card hover:bg-accent/60 group flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-ring"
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

          {/* ─── Toolbar: search, language, sort, view toggle ────────────── */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <Input
                ref={inputRef}
                aria-label="Search repositories"
                placeholder="Search repositories…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setQuery("");
                    setActiveIndex(0);
                  } else if (event.key === "ArrowDown" && viewMode === "list") {
                    event.preventDefault();
                    focusRow(activeIndex + 1);
                  } else if (event.key === "ArrowUp" && viewMode === "list") {
                    event.preventDefault();
                    focusRow(activeIndex - 1);
                  } else if (event.key === "Enter") {
                    const target = filtered[Math.min(activeIndex, filtered.length - 1)];
                    if (target) router.push(`/code-viewer/${target.id}`);
                  }
                }}
                className="bg-card border-border h-9 pl-8 text-sm"
              />
            </div>

            {availableLanguages.length > 0 && (
              <Select value={languageFilter} onValueChange={setLanguageFilter}>
                <SelectTrigger
                  aria-label="Filter by language"
                  className="bg-card border-border h-9 w-[150px] text-xs"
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

            <Select value={sort} onValueChange={(v) => setSort(v as SortMode)}>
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
                  "flex h-full cursor-pointer items-center rounded-[4px] px-2 transition-colors",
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
                  "flex h-full cursor-pointer items-center rounded-[4px] px-2 transition-colors",
                  viewMode === "grid"
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* ─── No results ─────────────────────────────────────────────── */}
          {filtered.length === 0 ? (
            <div className="border-border bg-card rounded-lg border py-12 text-center">
              <p className="text-foreground text-sm font-medium">
                No matching repositories
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {query.trim()
                  ? `Nothing matched “${query.trim()}”.`
                  : "No repositories use the selected language."}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-3 text-xs"
                onClick={() => {
                  setQuery("");
                  setLanguageFilter("all");
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : viewMode === "list" ? (
            /* ─── List View ─────────────────────────────────────────────── */
            <ul
              ref={listRef}
              className="border-border bg-card divide-border/70 divide-y rounded-xl border overflow-hidden"
            >
              {filtered.map((project) => {
                const total = fileCountOf(project);
                const lang = mainLanguage(project.languages);
                const status = getStatus(project);
                const description =
                  project.briefing?.description || repoPathOf(project.githubUrl);
                const recency = project.lastSyncedAt
                  ? formatRelativeShort(project.lastSyncedAt)
                  : "Never";
                const isSyncing = syncingId === project.id;

                return (
                  <li key={project.id} className="group relative flex items-center">
                    <Link
                      href={`/code-viewer/${project.id}`}
                      data-row-link
                      className="hover:bg-accent/50 flex min-w-0 flex-1 items-center gap-3.5 px-4 py-3 pr-20 transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <span
                        aria-hidden="true"
                        className="bg-muted border-border text-foreground/85 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold"
                      >
                        {project.projectName.charAt(0).toUpperCase()}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="text-foreground truncate text-sm font-medium">
                            {project.projectName}
                          </span>{" "}
                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center gap-1.5 text-[11px] whitespace-nowrap",
                              status.textClass,
                            )}
                          >
                            <span
                              className={cn("h-1.5 w-1.5 shrink-0 rounded-full", status.dotClass)}
                              aria-hidden="true"
                            />
                            {status.label}
                          </span>
                        </span>{" "}
                        <span className="text-muted-foreground mt-0.5 block truncate text-xs">
                          {description}
                        </span>{" "}
                      </span>

                      <span className="text-muted-foreground hidden shrink-0 items-center gap-3.5 text-xs whitespace-nowrap md:flex">
                        {lang ? (
                          <span className="inline-flex w-22 items-center gap-1.5 truncate">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full opacity-85"
                              style={{ backgroundColor: lang.color || "#737373" }}
                            />
                            <span className="truncate">{lang.name}</span>
                          </span>
                        ) : (
                          <span className="w-22 text-muted-foreground/50">—</span>
                        )}

                        <span className="w-16 text-right font-mono tabular-nums">
                          {formatCount(total)} files
                        </span>

                        <span
                          className="inline-flex w-10 items-center justify-end gap-1 font-mono tabular-nums"
                          title={`${project.totalBranches ?? 0} branches`}
                        >
                          <GitBranch className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {formatCount(project.totalBranches ?? 0)}
                        </span>

                        <span
                          className="w-16 text-right font-mono tabular-nums"
                          title={
                            project.lastSyncedAt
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
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-foreground h-7 w-7"
                            aria-label={`Re-sync ${project.projectName}`}
                            disabled={isSyncing}
                            onClick={(e) => handleResync(e, project.id)}
                          >
                            <RefreshCw
                              className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")}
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
                            className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </TooltipTrigger>
                        <TooltipContent>Open on GitHub</TooltipContent>
                      </Tooltip>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            /* ─── Grid View ─────────────────────────────────────────────── */
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((project) => {
                const total = fileCountOf(project);
                const lang = mainLanguage(project.languages);
                const status = getStatus(project);
                const description =
                  project.briefing?.description || repoPathOf(project.githubUrl);
                const recency = project.lastSyncedAt
                  ? formatRelativeShort(project.lastSyncedAt)
                  : "Never";
                const isSyncing = syncingId === project.id;

                return (
                  <div
                    key={project.id}
                    className="border-border bg-card hover:border-foreground/25 group relative flex flex-col rounded-xl border transition-colors duration-150"
                  >
                    <Link
                      href={`/code-viewer/${project.id}`}
                      data-row-link
                      className="flex flex-1 flex-col rounded-xl p-4 outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="bg-muted border-border text-foreground/85 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold"
                        >
                          {project.projectName.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="text-foreground truncate text-sm font-medium">
                            {project.projectName}
                          </h2>
                          <span
                            className={cn(
                              "mt-0.5 inline-flex items-center gap-1.5 text-[11px] whitespace-nowrap",
                              status.textClass,
                            )}
                          >
                            <span
                              className={cn("h-1.5 w-1.5 shrink-0 rounded-full", status.dotClass)}
                              aria-hidden="true"
                            />
                            {status.label}
                          </span>
                        </div>
                      </div>

                      <p className="text-muted-foreground mt-3 line-clamp-2 min-h-[2rem] text-xs leading-relaxed">
                        {description}
                      </p>

                      <div className="text-muted-foreground mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] whitespace-nowrap">
                        {lang && (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full opacity-85"
                              style={{ backgroundColor: lang.color || "#737373" }}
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
                        <span className="ml-auto font-mono tabular-nums">
                          {recency}
                        </span>
                      </div>
                    </Link>

                    <div className="border-border/70 flex items-center justify-end gap-1 border-t px-2 py-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-foreground h-7 gap-1.5 px-2 text-[11px]"
                        disabled={isSyncing}
                        onClick={(e) => handleResync(e, project.id)}
                      >
                        <RefreshCw
                          className={cn("h-3 w-3", isSyncing && "animate-spin")}
                          aria-hidden="true"
                        />
                        Re-sync
                      </Button>
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] transition-colors duration-150"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        GitHub
                      </a>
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
