"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";

import { MotionConfig } from "framer-motion";
import { useProjectDetails } from "@/features/projects/hooks/use-project";
import ProjectHeader from "./project-header";
import SectionRail, { tabId, tabPanelId } from "./rail/section-rail";
import ProjectError from "./project-error";
import { SectionSkeleton } from "./workspace-skeleton";
import OverviewDashboard from "./overview";
import type { WorkspaceSeed } from "@/features/projects/types/overview.types";
import { useOverview } from "@/features/projects/hooks/use-overview";
import { trpc } from "@/src/lib/trpc/client";
import {
  PROJECT_COMMAND_EVENT,
  PROJECT_SECTIONS,
  type ProjectCommand,
  readWorkspaceLocation,
  workspaceUrl,
} from "./workspace-navigation";
import {
  ProjectActionsProvider,
  useProjectActionController,
} from "./project-actions";
import { InlineError } from "./workspace-ui";
import type { FileNavigationRequest } from "./code-viewer";
import type { ProjectTab } from "@/features/projects/types/project.types";
import type { ActivityWindow } from "./overview/activity-panel";

// Secondary tabs stay code-split so initial load stays light; OverviewDashboard
// is imported statically because it is the default route and the server already
// prefetches its data — lazy-loading it would only add a chunk waterfall and a
// skeleton flash after hydration.
const CodeViewer = dynamic(() => import("./code-viewer"), {
  loading: SectionSkeleton,
});
const CommitsTab = dynamic(() => import("./tab-content/commits-tab"), {
  loading: SectionSkeleton,
});
const PullRequestsTab = dynamic(() => import("./tab-content/pr-tab"), {
  loading: SectionSkeleton,
});
const IssuesTab = dynamic(() => import("./tab-content/issues-tab"), {
  loading: SectionSkeleton,
});
const TeamTab = dynamic(() => import("./tab-content/team-tab"), {
  loading: SectionSkeleton,
});
const SettingsTab = dynamic(() => import("./tab-content/settings-tab"), {
  loading: SectionSkeleton,
});
const ProjectDetailsDrawer = dynamic(() => import("./project-details-drawer"), {
  ssr: false,
});

export default function ProjectPage({ seed }: { seed: WorkspaceSeed }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { section: activeTab, days: activityWindow } =
    readWorkspaceLocation(searchParams);
  const { projectId } = seed.shell;
  const isOverview = activeTab === "overview";
  const overview = useOverview(seed, activityWindow, isOverview);
  const { shell } = overview;
  const credits = trpc.project.getCredits.useQuery(undefined, {
    enabled: isOverview,
    staleTime: 60_000,
  });
  const [reportsOpen, setReportsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [fileRequest, setFileRequest] = useState<FileNavigationRequest | null>(
    null,
  );
  const fileRequestIdRef = useRef(0);
  const [visited, setVisited] = useState<Set<ProjectTab>>(
    () => new Set([activeTab]),
  );
  const needsDetails =
    activeTab === "team" ||
    activeTab === "settings" ||
    detailsOpen ||
    reportsOpen;
  const {
    data: project,
    isLoading,
    isError,
    isFetching: detailsFetching,
    error,
    refetch,
  } = useProjectDetails(projectId, needsDetails);
  const lastSync = useRef(shell.lastSyncedAt);
  useEffect(() => {
    if (lastSync.current !== shell.lastSyncedAt && project) void refetch();
    lastSync.current = shell.lastSyncedAt;
  }, [shell.lastSyncedAt, project, refetch]);
  const actions = useProjectActionController(
    projectId,
    isOverview &&
      (!overview.coverage.data?.canAskAI ||
        overview.coverage.failed ||
        overview.coverage.fetching ||
        credits.data === 0 ||
        overview.busy ||
        overview.statusError)
      ? null
      : shell.embeddingStatus,
    overview.busy || shell.embeddingStatus === "processing",
    overview.onQueued,
  );

  const navigate = useCallback(
    (tab: ProjectTab) => {
      const url = workspaceUrl(
        pathname,
        new URLSearchParams(window.location.search),
        { section: tab },
      );
      if (url !== `${window.location.pathname}${window.location.search}`)
        window.history.pushState(null, "", url);
      setVisited((previous) =>
        previous.has(tab) ? previous : new Set([...previous, tab]),
      );
    },
    [pathname],
  );
  const setActivityWindow = useCallback(
    (days: ActivityWindow) => {
      window.history.replaceState(
        null,
        "",
        workspaceUrl(pathname, new URLSearchParams(window.location.search), {
          days,
        }),
      );
    },
    [pathname],
  );
  useEffect(() => {
    setVisited((previous) =>
      previous.has(activeTab) ? previous : new Set([...previous, activeTab]),
    );
  }, [activeTab]);
  const openSection = useCallback(
    (tab: ProjectTab) => {
      navigate(tab);
      requestAnimationFrame(() => {
        document
          .getElementById(tabPanelId(tab))
          ?.focus({ preventScroll: true });
      });
    },
    [navigate],
  );
  const openDetails = useCallback(() => setDetailsOpen(true), []);
  const openFiles = useCallback(() => openSection("files"), [openSection]);
  const openFile = useCallback(
    (filePath: string, line?: number | null, endLine?: number | null) => {
      const normalized = filePath.trim();
      if (!normalized) {
        openFiles();
        return;
      }
      const hasLine =
        typeof line === "number" && Number.isFinite(line) && line >= 1;
      const startLine = hasLine ? Math.floor(line) : null;
      const endLineNorm =
        startLine !== null &&
        typeof endLine === "number" &&
        Number.isFinite(endLine) &&
        Math.floor(endLine) > startLine
          ? Math.floor(endLine)
          : startLine;
      const lineParam =
        startLine !== null
          ? endLineNorm !== null && endLineNorm > startLine
            ? `${startLine}-${endLineNorm}`
            : `${startLine}`
          : null;
      const url = workspaceUrl(
        pathname,
        new URLSearchParams(window.location.search),
        {
          section: "files",
          file: normalized,
          line: lineParam,
        },
      );
      if (url !== `${window.location.pathname}${window.location.search}`) {
        window.history.pushState(null, "", url);
      }
      fileRequestIdRef.current += 1;
      setFileRequest({
        id: fileRequestIdRef.current,
        path: normalized,
        line:
          startLine !== null && endLineNorm !== null
            ? { start: startLine, end: endLineNorm }
            : null,
      });
      setVisited((previous) =>
        previous.has("files") ? previous : new Set([...previous, "files"]),
      );
      requestAnimationFrame(() => {
        document
          .getElementById(tabPanelId("files"))
          ?.focus({ preventScroll: true });
      });
    },
    [openFiles, pathname],
  );

  useEffect(() => {
    const command = (event: Event) => {
      const detail = (event as CustomEvent<ProjectCommand>).detail;
      if (detail === "details") setDetailsOpen(true);
      else if (PROJECT_SECTIONS.some((section) => section.id === detail))
        openSection(detail);
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]",
        ) ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      // Single-key shortcuts only run from the workspace background, so they
      // never override typing or shortcuts inside interactive sections.
      if (!target?.closest("[data-project-shortcuts]")) return;
      if (event.shiftKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        setDetailsOpen(true);
      }
      if (event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        openSection("files");
      }
    };
    window.addEventListener(PROJECT_COMMAND_EVENT, command);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener(PROJECT_COMMAND_EVENT, command);
      window.removeEventListener("keydown", shortcut);
    };
  }, [openSection]);

  if (
    overview.denied ||
    (error?.data?.code &&
      ["NOT_FOUND", "UNAUTHORIZED", "FORBIDDEN"].includes(error.data.code))
  ) {
    const signedOut =
      overview.denied === 401 || error?.data?.code === "UNAUTHORIZED";
    return (
      <ProjectError
        code={signedOut ? "UNAUTHORIZED" : "NOT_FOUND"}
        message={signedOut ? "Sign in again to view this project." : null}
        onRetry={() => window.location.reload()}
      />
    );
  }
  const isFiles = activeTab === "files";
  const work = overview.backlog.data;
  const railCounts = {
    ...(work
      ? { issues: work.openIssues, "pull-requests": work.openPullRequests }
      : {}),
    files: overview.coverage.data?.storedFiles,
  };
  const projectName = project?.projectName ?? shell.projectName;
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.2 }}>
      <ProjectActionsProvider actions={actions} projectName={projectName}>
        <div
          className={
            isFiles
              ? "project-workspace bg-background text-foreground flex h-(--app-viewport-height) min-h-[520px] flex-col overflow-hidden"
              : "project-workspace bg-background text-foreground min-h-(--app-viewport-height)"
          }
          data-project-shortcuts
        >
          <ProjectHeader
            overview={isOverview}
            projectName={projectName}
            githubUrl={shell.githubUrl}
            isLoading={false}
            projectId={projectId}
            onOpenCodeViewer={openFiles}
            onOpenDetails={openDetails}
            syncStatus={shell.syncStatus}
            readiness={
              overview.busy
                ? "syncing"
                : overview.coverage.fetching
                  ? undefined
                  : overview.coverage.data?.state
            }
            asOf={shell.asOf}
            notice={overview.busy ? undefined : overview.notice}
            unavailable={overview.coverage.failed || overview.statusError}
            onRenamed={overview.onRenamed}
            lastSyncedAt={shell.lastSyncedAt}
            createdAt={new Date(shell.createdAt)}
          />
          <SectionRail
            activeTab={activeTab}
            onTabChange={navigate}
            counts={railCounts}
          />
          <div
            className={
              isFiles
                ? "project-content flex min-h-0 w-full flex-1 flex-col"
                : "project-content mx-auto max-w-[1280px] px-4 pt-4 pb-12 sm:px-6 lg:px-8"
            }
          >
            {overview.statusError && (
              <InlineError
                message="Couldn’t update file sync status."
                onRetry={overview.retryStatus}
              />
            )}
            {isError && needsDetails && (
              <div className={isFiles ? "shrink-0 px-4 py-2 sm:px-6" : "mb-5"}>
                <InlineError
                  message="Couldn’t refresh project details. Showing the last available data."
                  onRetry={() => void refetch()}
                  pending={detailsFetching}
                />
              </div>
            )}
            <div
              className={
                isFiles ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0"
              }
            >
              {PROJECT_SECTIONS.map(({ id }) => {
                const isPanelActive = activeTab === id;
                const isFilesPanel = id === "files";
                return (
                  <div
                    key={id}
                    id={tabPanelId(id)}
                    role="tabpanel"
                    aria-labelledby={tabId(id)}
                    tabIndex={0}
                    hidden={!isPanelActive}
                    className={
                      !isPanelActive
                        ? "hidden"
                        : isFilesPanel
                          ? "project-section focus-visible:ring-ring flex min-h-0 min-w-0 flex-1 flex-col focus-visible:ring-2 focus-visible:outline-none"
                          : "project-section focus-visible:ring-ring min-w-0 focus-visible:ring-2 focus-visible:outline-none"
                    }
                  >
                    {visited.has(id) &&
                      ((id === "settings" || id === "team") && !project ? (
                        isLoading ? (
                          <SectionSkeleton />
                        ) : null
                      ) : (
                        <>
                          {id === "overview" && (
                            <OverviewDashboard
                              shell={shell}
                              activity={overview.activity}
                              backlog={overview.backlog}
                              coverage={overview.coverage}
                              snapshot={overview.snapshot}
                              window={activityWindow}
                              onWindowChange={setActivityWindow}
                              onAskAIWithPrompt={actions.askAIWithPrompt}
                              isAskingAI={actions.asking}
                              indexUnavailable={
                                overview.coverage.failed ||
                                overview.statusError ||
                                overview.coverage.fetching
                              }
                              onSync={actions.syncProject}
                              isSyncing={actions.syncing}
                              onNavigate={openSection}
                              onOpenFile={openFile}
                              onOpenDetails={openDetails}
                              creditsRemaining={credits.data ?? null}
                              project={project}
                              reportsOpen={reportsOpen}
                              setReportsOpen={setReportsOpen}
                              onRetryDetails={() => void refetch()}
                              detailsFailed={isError}
                            />
                          )}
                          {id === "commits" && (
                            <CommitsTab repoUrl={shell.githubUrl} />
                          )}
                          {id === "pull-requests" && (
                            <PullRequestsTab
                              projectId={projectId}
                              repoUrl={shell.githubUrl}
                            />
                          )}
                          {id === "issues" && (
                            <IssuesTab
                              projectId={projectId}
                              repoUrl={shell.githubUrl}
                            />
                          )}
                          {id === "files" && (
                            <CodeViewer
                              projectId={projectId}
                              createdAt={new Date(shell.createdAt)}
                              isActive={isFiles}
                              fileRequest={fileRequest}
                            />
                          )}
                          {id === "team" && isPanelActive && (
                            <TeamTab
                              projectId={projectId}
                              window={activityWindow}
                              onWindowChange={setActivityWindow}
                              totalContributors={
                                project?.totalContributors ?? 0
                              }
                            />
                          )}
                          {id === "settings" && project && (
                            <SettingsTab project={project} />
                          )}
                        </>
                      ))}
                  </div>
                );
              })}
            </div>
          </div>
          {detailsOpen && isLoading && (
            <p
              className="bg-card fixed right-5 bottom-5 rounded-md p-4 text-sm"
              role="status"
            >
              Loading repository details…
            </p>
          )}
          {project && detailsOpen && (
            <ProjectDetailsDrawer
              open={detailsOpen}
              onOpenChange={setDetailsOpen}
              project={project}
              coverage={overview.coverage.data}
              snapshot={overview.snapshot.data}
            />
          )}
        </div>
      </ProjectActionsProvider>
    </MotionConfig>
  );
}
