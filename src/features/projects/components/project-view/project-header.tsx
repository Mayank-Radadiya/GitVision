"use client";

import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Code2,
  FolderGit2,
  MessageSquare,
  MoreHorizontal,
  Trash2,
  RefreshCw,
  Loader2,
  PanelRight,
  Search,
  Github,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/shared/components/ui/dropdown-menu";
import { IndexingStatusBadge } from "./indexing-status-badge";
import EditableProjectName from "./editable-project-name";
import { describeSyncFreshness } from "./overview/repo-vitals";
import { useNow } from "./overview/use-now";
import { OPEN_COMMAND_EVENT } from "./workspace-navigation";
import { useProjectActions } from "./project-actions";
import { cn } from "@/shared/lib/utils";
import { formatRelativeShort } from "@/shared/lib/format";

export function ProjectOptionsDropdown() {
  const actions = useProjectActions();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Project actions menu"
          className="text-muted-foreground hover:text-foreground size-8 rounded-lg transition-colors active:scale-[0.97] sm:size-9"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="project-workspace w-48">
        <DropdownMenuItem
          onSelect={actions.syncProject}
          disabled={actions.syncing || actions.deleting}
        >
          {actions.syncing ? (
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          {actions.syncing ? "Queueing sync…" : "Sync files"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={actions.requestDelete}
          disabled={actions.deleting || actions.syncing}
          className="text-destructive focus:text-destructive"
        >
          <Trash2 className="size-4" />
          Delete project
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface ProjectHeaderProps {
  overview?: boolean;
  projectName?: string;
  githubUrl?: string;
  isLoading: boolean;
  projectId: string;
  onOpenCodeViewer: () => void;
  onOpenDetails: () => void;
  embeddingStatus?: string | null;
  totalFiles?: number | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
  lastSyncedAt?: Date | string | null;
}

function ProjectHeader({
  overview = false,
  projectName,
  githubUrl,
  isLoading,
  projectId,
  onOpenCodeViewer,
  onOpenDetails,
  embeddingStatus,
  totalFiles,
  indexedFileCount,
  totalFileCount,
  lastSyncedAt,
}: ProjectHeaderProps) {
  const now = useNow();
  const actions = useProjectActions();
  const [copiedSlug, setCopiedSlug] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const repoSlug = githubUrl
    ? githubUrl
        .replace(/^https?:\/\/github\.com\//, "")
        .replace(/\.git$/, "")
        .replace(/\/$/, "")
    : null;
  const repoHref = githubUrl ? githubUrl.replace(/\.git$/, "") : null;
  const freshness =
    lastSyncedAt && now ? describeSyncFreshness(lastSyncedAt, now) : null;

  const copySlug = () => {
    if (!repoSlug) return;
    void navigator.clipboard.writeText(repoSlug).then(
      () => {
        setCopiedSlug(true);
        toast.success("Repository slug copied");
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopiedSlug(false), 1800);
      },
      () => toast.error("Couldn’t copy repository slug"),
    );
  };

  return (
    <header className="project-header-surface border-border border-b">
      <div className="mx-auto max-w-[1280px] px-4 pt-3 pb-3.5 sm:px-6 lg:px-8">
        <div className="mb-2.5 flex h-8 items-center justify-between gap-3 pl-12 md:pl-0">
          <nav
            aria-label="Breadcrumb"
            className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs"
          >
            <Link
              href="/dashboard"
              className="hover:text-foreground transition-colors"
            >
              Projects
            </Link>
            <ChevronRight
              className="size-3 shrink-0 text-[var(--ws-subtle)]"
              aria-hidden="true"
            />
            <span
              aria-current="page"
              className="text-foreground truncate font-medium"
            >
              {projectName || "Project"}
            </span>
          </nav>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Open command palette"
            onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_EVENT))}
            className="border-border bg-card/80 text-muted-foreground hover:text-foreground h-8 shrink-0 gap-2 rounded-lg border px-2.5 text-xs transition-all duration-150 hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-inset)] active:scale-[0.98]"
          >
            <Search className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Search commands</span>
            <kbd className="border-border hidden rounded border bg-[var(--ws-surface-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ws-subtle)] sm:inline">
              ⌘ / Ctrl K
            </kbd>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-[1_1_300px] items-center gap-3">
            {isLoading ? (
              <>
                <Skeleton className="size-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-6 w-44" />
                  <Skeleton className="h-4 w-64 max-w-full" />
                </div>
              </>
            ) : (
              <>
                <div
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ws-accent-border)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] shadow-[inset_0_1px_0_0_var(--ws-top-highlight)]"
                  aria-hidden="true"
                >
                  <FolderGit2 className="size-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h1
                    className={cn(
                      "min-w-0",
                      overview && "project-overview-title",
                    )}
                  >
                    <EditableProjectName
                      projectId={projectId}
                      name={projectName || "Project"}
                    />
                  </h1>
                  <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
                    {repoHref && repoSlug && (
                      <span className="inline-flex max-w-full min-w-0 items-center gap-1">
                        <a
                          href={repoHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-foreground inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-sm font-mono text-[12px] transition-colors"
                        >
                          <Github
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">{repoSlug}</span>
                          <ExternalLink
                            className="size-3 shrink-0 opacity-70"
                            aria-hidden="true"
                          />
                        </a>
                        <button
                          type="button"
                          onClick={copySlug}
                          aria-label={`Copy repository slug ${repoSlug}`}
                          title={copiedSlug ? "Copied" : "Copy owner/repo"}
                          className="text-muted-foreground hover:text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-all duration-150 hover:bg-[var(--ws-surface-inset)] active:scale-95"
                        >
                          {copiedSlug ? (
                            <Check
                              className="text-gv-moss size-3"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="size-3" aria-hidden="true" />
                          )}
                        </button>
                      </span>
                    )}

                    {lastSyncedAt && (
                      <span
                        title={new Date(lastSyncedAt).toLocaleString()}
                        className={cn(
                          "inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums",
                          freshness?.className,
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="bg-border hidden size-1 rounded-full sm:inline-block"
                        />
                        {overview && now
                          ? `Files synced ${freshness?.freshness === "fresh" ? "just now" : formatRelativeShort(lastSyncedAt, now)}`
                          : (freshness?.label ?? "Files synced")}
                      </span>
                    )}

                    <IndexingStatusBadge
                      staticQueue={overview}
                      embeddingStatus={embeddingStatus}
                      indexedFileCount={indexedFileCount}
                      totalFileCount={totalFileCount}
                      totalFiles={totalFiles}
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          <div
            className={cn(
              "flex flex-wrap items-center gap-1 sm:gap-2",
              overview && "project-overview-actions",
            )}
          >
            <Button
              variant="outline"
              disabled={isLoading}
              onClick={onOpenCodeViewer}
              className="border-border bg-card h-9 rounded-lg px-2.5 text-[13px] transition-all duration-150 hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-inset)] active:scale-[0.98] sm:px-3 sm:text-sm"
            >
              <Code2 className="size-4" aria-hidden="true" />
              Browse code
            </Button>
            <Button
              disabled={
                isLoading ||
                !actions.canAsk ||
                actions.asking ||
                actions.deleting
              }
              onClick={actions.askAI}
              title={
                actions.canAsk
                  ? "Start a project chat"
                  : "AI chat becomes available when the repository index is ready"
              }
              className="h-9 rounded-lg px-2.5 text-[13px] font-medium shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18),0_1px_2px_rgb(0_0_0_/_0.2)] transition-all duration-150 active:scale-[0.98] sm:px-3.5 sm:text-sm"
            >
              {actions.asking ? (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <MessageSquare className="size-4" aria-hidden="true" />
              )}
              {actions.asking ? "Opening…" : "Ask AI"}
            </Button>
            <span
              className="bg-border mx-0.5 hidden h-5 w-px sm:inline-block"
              aria-hidden="true"
            />
            <Button
              variant="ghost"
              size="icon"
              disabled={isLoading || actions.syncing || actions.deleting}
              aria-label="Sync repository files"
              aria-busy={overview && actions.syncing ? true : undefined}
              title={
                overview && actions.syncing
                  ? "Queueing file sync"
                  : "Sync repository files"
              }
              onClick={actions.syncProject}
              className="text-muted-foreground hover:text-foreground size-8 rounded-lg transition-all duration-150 active:scale-95 sm:size-9"
            >
              <RefreshCw
                className={cn(
                  "size-4",
                  actions.syncing && "animate-spin motion-reduce:animate-none",
                )}
                aria-hidden="true"
              />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={isLoading}
              aria-label="Open project details"
              title="Open project details (Shift+D)"
              onClick={onOpenDetails}
              className="text-muted-foreground hover:text-foreground size-8 rounded-lg transition-all duration-150 active:scale-95 sm:size-9"
            >
              <PanelRight className="size-4" aria-hidden="true" />
            </Button>
            {!isLoading && <ProjectOptionsDropdown />}
          </div>
        </div>
      </div>
    </header>
  );
}
export default memo(ProjectHeader);
