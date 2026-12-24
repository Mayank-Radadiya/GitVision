"use client";

/**
 * Code Viewer Detail Shell — client chrome for `/code-viewer/[projectId]`.
 *
 * Reads project header metadata straight from `useIndexedProjectFiles` (which
 * the Server Component prefetches), eliminating the duplicate `getDetails`
 * round-trip on mount.
 */

import { Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  FolderGit2,
  LayoutDashboard,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useIndexedProjectFiles } from "@/features/projects/hooks/use-project";
import { cn } from "@/shared/lib/utils";
import CodeViewer from "@/features/projects/components/project-view/code-viewer";

interface CodeViewerDetailShellProps {
  projectId: string;
}

function StatusBadge({ status }: { status: string | undefined }) {
  switch (status) {
    case "completed":
      return (
        <span className="border-[var(--cv-ok)]/25 bg-[var(--cv-ok)]/10 text-[var(--cv-ok)] hidden shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--cv-ok)]" aria-hidden="true" />
          AI ready
        </span>
      );
    case "processing":
      return (
        <span className="border-[var(--cv-warn)]/25 bg-[var(--cv-warn)]/10 text-[var(--cv-warn)] hidden shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap sm:inline-flex">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--cv-warn)]" aria-hidden="true" />
          Syncing
        </span>
      );
    case "pending":
      return (
        <span className="border-[var(--cv-warn)]/25 bg-[var(--cv-warn)]/10 text-[var(--cv-warn)] hidden shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--cv-warn)]" aria-hidden="true" />
          Queued
        </span>
      );
    case "partial":
      return (
        <span className="border-[var(--cv-warn)]/25 bg-[var(--cv-warn)]/10 text-[var(--cv-warn)] hidden shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--cv-warn)]" aria-hidden="true" />
          Partial
        </span>
      );
    case "failed":
      return (
        <span className="border-[var(--cv-bad)]/25 bg-[var(--cv-bad)]/10 text-[var(--cv-bad)] hidden shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium whitespace-nowrap sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--cv-bad)]" aria-hidden="true" />
          Attention
        </span>
      );
    default:
      return null;
  }
}

export default function CodeViewerDetailShell({
  projectId,
}: CodeViewerDetailShellProps) {
  const router = useRouter();
  const { data, isLoading, error } = useIndexedProjectFiles(projectId);
  const project = data?.project;

  const repoPath = project?.githubUrl
    ?.replace(/^https?:\/\/(www\.)?github\.com\//, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");

  if (error) {
    return (
      <div className="code-view-surface flex h-[100dvh] items-center justify-center px-6">
        <div className="border-border bg-card max-w-md rounded-xl border p-6 text-center">
          <AlertTriangle
            className="text-destructive mx-auto mb-3 h-6 w-6"
            aria-hidden="true"
          />
          <h2 className="mb-1.5 text-base font-semibold">
            Could not open this repository
          </h2>
          <p className="text-muted-foreground mb-4 text-sm">
            The viewer needs the project to load before it can show any files.
          </p>
          <details className="text-muted-foreground bg-muted/40 mb-5 rounded-md px-3 py-2 text-left text-xs">
            <summary className="cursor-pointer">Technical detail</summary>
            <p className="mt-2 font-mono break-words">
              {error instanceof Error ? error.message : "Unknown error"}
            </p>
          </details>
          <div className="flex justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/code-viewer")}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All repositories
            </Button>
            <Button size="sm" onClick={() => window.location.reload()}>
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="code-view-surface antialiased flex h-[100dvh] flex-col overflow-hidden">
      <header className="border-border bg-card flex h-12 shrink-0 items-center gap-2.5 border-b px-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.push("/code-viewer")}
          aria-label="Back to repositories"
          title="Back to repositories"
          className="text-muted-foreground hover:text-foreground h-8 w-8 shrink-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>

        <span
          aria-hidden="true"
          className="bg-muted border-border text-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-semibold"
        >
          {isLoading ? "…" : project?.projectName?.charAt(0).toUpperCase() || "R"}
        </span>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className="min-w-0 truncate text-sm font-medium tracking-tight">
            {isLoading
              ? "Loading repository…"
              : project?.projectName || "Repository"}
          </h1>
          <StatusBadge status={project?.status} />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {project && (
            <Link
              href={`/dashboard/user-project/${projectId}`}
              className={cn(
                "text-muted-foreground hover:text-foreground hover:bg-accent hidden h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-ring md:inline-flex",
              )}
            >
              <LayoutDashboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Overview
            </Link>
          )}

          {project?.githubUrl && (
            <a
              href={project.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground hover:bg-accent hidden h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-ring sm:inline-flex"
            >
              <FolderGit2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="max-w-56 truncate font-mono">{repoPath}</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          )}
        </div>
      </header>

      <Suspense
        fallback={
          <div className="flex flex-1 gap-3 p-4">
            <Skeleton className="hidden h-full w-64 rounded-md lg:block" />
            <Skeleton className="h-full flex-1 rounded-md" />
          </div>
        }
      >
        <CodeViewer projectId={projectId} fill="page" />
      </Suspense>
    </div>
  );
}
