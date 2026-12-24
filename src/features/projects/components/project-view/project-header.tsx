"use client";

import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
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
import { ProjectStatusBadge } from "./project-status-badge";
import EditableProjectName from "./editable-project-name";
import { OPEN_COMMAND_EVENT } from "./workspace-navigation";
import { useProjectActions } from "./project-actions";
import { cn } from "@/shared/lib/utils";
import { safeExternalUrl } from "@/shared/lib/url";

export function ProjectOptionsDropdown() {
  const actions = useProjectActions();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Project actions menu"
          className="text-muted-foreground hover:text-foreground size-8 rounded-[var(--gv-radius-md)] transition-colors duration-150 motion-reduce:transition-none"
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
  onOpenCodeViewer?: () => void;
  onOpenDetails: () => void;
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
}

function ProjectHeader({
  overview = false,
  projectName,
  githubUrl,
  isLoading,
  projectId,
  onOpenDetails,
  syncStatus,
  lastSyncedAt,
  createdAt,
  lastSyncError,
}: ProjectHeaderProps) {
  const actions = useProjectActions();
  const [copiedSlug, setCopiedSlug] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const repoHref = safeExternalUrl(githubUrl, { stripGitSuffix: true });
  const repoSlug = repoHref
    ? repoHref
        .replace(/^https?:\/\/(www\.)?github\.com\//, "")
        .replace(/\/$/, "")
    : null;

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
    <header className="project-header-surface border-border bg-card shrink-0 border-b">
      <div className="mx-auto max-w-[1280px] px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="mb-2 flex items-center justify-between gap-3 pl-12 md:pl-0">
          <nav
            aria-label="Breadcrumb"
            className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs"
          >
            <Link
              href="/dashboard"
              className="hover:text-foreground rounded-[var(--gv-radius-sm)] transition-colors duration-150 motion-reduce:transition-none"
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
            className="border-border bg-background text-muted-foreground hover:text-foreground h-7 shrink-0 gap-1.5 rounded-[var(--gv-radius-md)] border px-2 text-xs transition-colors duration-150 hover:border-[var(--ws-border-strong)] motion-reduce:transition-none"
          >
            <Search className="size-3" aria-hidden="true" />
            <span className="hidden sm:inline">Commands</span>
            <kbd className="border-border hidden rounded-[var(--gv-radius-sm)] border bg-[var(--ws-surface-inset)] px-1 font-mono text-[10px] text-[var(--ws-subtle)] sm:inline">
              ⌘K
            </kbd>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-[1_1_260px]">
            {isLoading ? (
              <div className="space-y-1.5">
                <Skeleton className="h-6 w-44" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h1
                    className={cn(
                      "min-w-0 text-lg font-semibold tracking-tight sm:text-xl",
                      overview && "project-overview-title",
                    )}
                  >
                    <EditableProjectName
                      projectId={projectId}
                      name={projectName || "Project"}
                    />
                  </h1>
                  <ProjectStatusBadge
                    variant="inline"
                    syncStatus={syncStatus}
                    lastSyncedAt={lastSyncedAt}
                    createdAt={createdAt}
                    lastSyncError={lastSyncError}
                  />
                </div>
                {repoHref && repoSlug && (
                  <div className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
                    <a
                      href={repoHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground focus-visible:ring-ring inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[var(--gv-radius-sm)] font-mono text-xs transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none"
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
                      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--gv-radius-sm)] transition-colors duration-150 hover:bg-[var(--ws-surface-inset)] focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none"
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
                  </div>
                )}
              </>
            )}
          </div>

          <div
            className={cn(
              "flex flex-wrap items-center gap-1.5",
              overview && "project-overview-actions",
            )}
          >
            <Button
              variant="outline"
              size="sm"
              disabled={isLoading || actions.syncing || actions.deleting}
              aria-label="Sync repository files"
              aria-busy={actions.syncing ? true : undefined}
              title={
                actions.syncing
                  ? "Queueing file sync"
                  : "Sync repository files"
              }
              onClick={actions.syncProject}
              className="border-border bg-background h-8 rounded-[var(--gv-radius-md)] px-2.5 text-xs font-medium transition-colors duration-150 hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-inset)] motion-reduce:transition-none sm:px-3"
            >
              <RefreshCw
                className={cn(
                  "size-3.5",
                  actions.syncing && "animate-spin motion-reduce:animate-none",
                )}
                aria-hidden="true"
              />
              <span>{actions.syncing ? "Syncing…" : "Sync"}</span>
            </Button>
            <Button
              size="sm"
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
              className="h-8 rounded-[var(--gv-radius-md)] px-2.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none sm:px-3"
            >
              {actions.asking ? (
                <Loader2
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <MessageSquare className="size-3.5" aria-hidden="true" />
              )}
              {actions.asking ? "Opening…" : "Ask AI"}
            </Button>
            <span
              className="bg-border mx-0.5 hidden h-4 w-px sm:inline-block"
              aria-hidden="true"
            />
            <Button
              variant="ghost"
              size="icon"
              disabled={isLoading}
              aria-label="Open project details"
              title="Open project details (Shift+D)"
              onClick={onOpenDetails}
              className="text-muted-foreground hover:text-foreground size-8 rounded-[var(--gv-radius-md)] transition-colors duration-150 motion-reduce:transition-none"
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
