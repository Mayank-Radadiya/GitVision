"use client";

/**
 * Minimalist project list with search, animated sort & filter transitions,
 * live SSE indexing progress, and calm quick actions (Code, Re-sync/Retry).
 * Chat options are intentionally excluded from the dashboard.
 */

import { memo, useCallback, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { FolderGit2 } from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/src/lib/trpc/client";
import { isTerminalIndexingStatus } from "@/src/lib/indexing-status";
import { useUserProjects } from "@/features/dashboard/hooks/use-dashboard";
import type { ProjectSortKey } from "@/features/dashboard/types/dashboard.types";
import ProjectSearchBar from "./project-search-bar";
import ProjectCard from "./project-card";
import ProjectListSkeleton from "./project-list-skeleton";
import EmptyState from "../empty-state";
import { useIndexingProgressStreams } from "./use-indexing-progress";

function ProjectList() {
  const reduced = useReducedMotion();
  const utils = trpc.useUtils();
  const { data, isLoading, isError } = useUserProjects();

  const projects = useMemo(() => {
    return Array.isArray(data) ? data : [];
  }, [data]);

  const liveProgressById = useIndexingProgressStreams(projects);

  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<ProjectSortKey>("recent");
  const [showAll, setShowAll] = useState(false);
  const [resyncingId, setResyncingId] = useState<string | null>(null);

  const resync = trpc.project.resync.useMutation({
    onSuccess: () => {
      toast.success("Re-sync queued. Progress will update automatically.");
      void utils.project.getDashboardData.invalidate();
    },
    onError: (error) => {
      toast.error(error.message || "Couldn't start re-sync.");
    },
    onSettled: () => setResyncingId(null),
  });

  const handleResync = useCallback(
    (projectId: string) => {
      if (resyncingId) return;
      setResyncingId(projectId);
      resync.mutate({ projectId });
    },
    [resyncingId, resync],
  );

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.projectName.toLowerCase().includes(q) ||
        p.githubUrl.toLowerCase().includes(q),
    );
  }, [projects, query]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    switch (sortKey) {
      case "name":
        return list.sort((a, b) => a.projectName.localeCompare(b.projectName));
      case "commits":
        return list.sort((a, b) => b.totalCommits - a.totalCommits);
      case "synced":
        return list.sort((a, b) => {
          const aTime = a.lastSyncedAt ? new Date(a.lastSyncedAt).getTime() : 0;
          const bTime = b.lastSyncedAt ? new Date(b.lastSyncedAt).getTime() : 0;
          return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
        });
      case "recent":
      default:
        return list.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
    }
  }, [filtered, sortKey]);

  const handleQueryChange = useCallback((q: string) => setQuery(q), []);
  const handleSortChange = useCallback(
    (k: ProjectSortKey) => setSortKey(k),
    [],
  );

  const DISPLAY_LIMIT = 6;
  const displayed = showAll ? sorted : sorted.slice(0, DISPLAY_LIMIT);
  const hasMore = sorted.length > DISPLAY_LIMIT;

  return (
    <section aria-labelledby="projects-heading">
      {/* Section Header */}
      <div className="mb-3.5 flex items-center gap-2">
        <FolderGit2
          className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
          aria-hidden="true"
        />
        <h2
          id="projects-heading"
          className="text-foreground text-[15px] font-semibold tracking-tight"
        >
          Your Projects
        </h2>
        {projects.length > 0 && (
          <span className="bg-secondary text-muted-foreground rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
            {projects.length}
          </span>
        )}
      </div>

      {/* Search + Sort */}
      {!isLoading && projects.length > 0 && (
        <div className="mb-3.5">
          <ProjectSearchBar
            query={query}
            onQueryChange={handleQueryChange}
            sortKey={sortKey}
            onSortChange={handleSortChange}
            resultCount={sorted.length}
            totalCount={projects.length}
          />
        </div>
      )}

      {/* Content */}
      {isLoading && <ProjectListSkeleton />}

      {!isLoading && isError && (
        <div
          role="alert"
          className="border-border bg-card flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-6 py-12 text-center"
        >
          <p className="text-foreground text-sm font-medium">
            Couldn&apos;t load your projects
          </p>
          <p className="text-muted-foreground text-xs">
            The request failed, so this is not an empty account. Try again in a
            moment.
          </p>
        </div>
      )}

      {!isLoading && !isError && projects.length === 0 && <EmptyState />}

      {!isLoading &&
        !isError &&
        sorted.length === 0 &&
        projects.length > 0 && (
          <p className="text-muted-foreground border-border bg-card rounded-2xl border px-4 py-10 text-center text-sm break-words">
            No projects match &ldquo;{query}&rdquo;
          </p>
        )}

      {!isLoading && !isError && sorted.length > 0 && (
        <>
          <div className="space-y-2.5">
            <AnimatePresence initial={false} mode="popLayout">
              {displayed.map((project, i) => {
                const live = !isTerminalIndexingStatus(project.embeddingStatus)
                  ? liveProgressById[project.id]
                  : undefined;
                return (
                  <motion.div
                    key={project.id}
                    layout={reduced ? false : "position"}
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, scale: 0.98 }}
                    transition={{
                      duration: reduced ? 0 : 0.2,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    <ProjectCard
                      id={project.id}
                      projectName={project.projectName}
                      githubUrl={project.githubUrl}
                      totalCommits={project.totalCommits}
                      totalContributors={project.totalContributors}
                      totalFiles={project.totalFiles}
                      languages={project.languages}
                      embeddingStatus={live?.status ?? project.embeddingStatus}
                      embeddingProgress={
                        live?.percentage ?? project.embeddingProgress
                      }
                      indexedFileCount={
                        live?.indexedFileCount ?? project.indexedFileCount
                      }
                      totalFileCount={
                        live?.totalFileCount ?? project.totalFileCount
                      }
                      embeddingError={live?.error ?? project.embeddingError}
                      lastSyncedAt={project.lastSyncedAt}
                      lastCommitDate={project.lastCommitDate}
                      createdAt={project.createdAt}
                      index={i}
                      onResync={handleResync}
                      isResyncing={resyncingId === project.id}
                    />
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {hasMore && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="border-border bg-card text-muted-foreground hover:border-blue-500/35 hover:text-foreground focus-visible:ring-ring mt-3 w-full cursor-pointer rounded-xl border py-2.5 text-center text-xs font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
            >
              {showAll ? "Show less" : `View all ${sorted.length} projects`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default memo(ProjectList);
