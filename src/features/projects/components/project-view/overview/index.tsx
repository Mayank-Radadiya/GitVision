"use client";

import { memo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Code2,
  GitCommitHorizontal,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/shared/components/ui/button";
import { formatCount } from "@/shared/lib/format";
import { trpc } from "@/src/lib/trpc/client";
import type {
  LanguageEntry,
  RepoBriefing,
  RepoRiskReport,
} from "@/db/schema";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { AiIntelligenceStrip } from "./ai-intelligence-strip";
import { ActivityPanel, type ActivityWindow } from "./activity-panel";
import { ReadinessPanel } from "./readiness-panel";
import { RepositorySnapshot } from "./repository-snapshot";
import { type WorkSummary } from "./work-items";
import { Composition } from "./composition";
import { TopContributors, type ContributorRowData } from "./top-contributors";
import { RepoBriefingSection } from "./repo-briefing";
import { RiskAnalysisSection } from "./risk-analysis-section";
import { RecentActivity, type RecentCommit } from "./recent-activity";

export interface OverviewInsights {
  days?: number;
  lastActivityAt?: Date | string | null;
  series: { date: string; commits: number }[];
  priorSeries?: { date: string; commits: number }[];
  totals?: {
    commitsInWindow: number;
    priorWindowCommits: number;
    activeDays: number;
  };
  work?: WorkSummary;
  contributors?: ContributorRowData[];
  fileLanguages?: { language: string; files: number }[];
  index?: { chunks: number; tokens: number };
  recentCommits?: RecentCommit[];
  lifecycle?: {
    firstCommitAt: Date | string | null;
    spanDays: number | null;
    bucketsAgree: boolean;
  };
}

export interface OverviewDashboardProps {
  projectId?: string;
  githubUrl?: string;
  onAskAI?: () => void;
  onAskAIWithPrompt?: (prompt: string) => void;
  isAskingAI?: boolean;
  onSync?: () => void;
  isSyncing?: boolean;
  onOpenDetails?: () => void;
  onRetryInsights?: () => void;
  onRetryDetails?: () => void;
  isPlaceholderData?: boolean;
  insights: OverviewInsights | undefined;
  isInsightsLoading: boolean;
  isInsightsFetching: boolean;
  /**
   * The insights aggregate failed. It is kept separate from "no insights yet"
   * because `project.getDetails` succeeded, so index health, the briefing and
   * repository status are still valid.
   */
  insightsError?: boolean;
  window: ActivityWindow;
  onWindowChange: (days: ActivityWindow) => void;

  embeddingStatus?: string | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
  totalFiles?: number | null;
  embeddingProgress?: number | null;
  embeddingError?: string | null;
  lastEmbeddingAttempt?: Date | string | null;

  totalCommits?: number | null;
  totalContributors?: number | null;
  estimatedTokens?: number | null;
  star?: number | null;
  forks?: number | null;
  totalBranches?: number | null;
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
  lastSyncedCommitSha?: string | null;
  briefingCommitSha?: string | null;
  riskReport?: RepoRiskReport | null;
  riskReportCommitSha?: string | null;
  creditsRemaining?: number | null;
  isAnalyzingRisks?: boolean;
  riskError?: string | null;
  riskErrorCode?: string | null;
  onRunRiskAnalysis?: (force: boolean) => void;
  languages: LanguageEntry[];
  briefing: RepoBriefing | null | undefined;

  onNavigate?: (tab: ProjectTab) => void;
  onOpenFile?: (
    path: string,
    line?: number | null,
    endLine?: number | null,
  ) => void;
}

function OverviewDashboard({
  projectId,
  insights,
  isInsightsLoading,
  isInsightsFetching,
  insightsError,
  window,
  onWindowChange,
  embeddingStatus,
  indexedFileCount,
  totalFileCount,
  totalFiles,
  embeddingProgress,
  embeddingError,
  lastEmbeddingAttempt,
  totalCommits,
  totalContributors,
  estimatedTokens,
  star,
  forks,
  totalBranches,
  syncStatus,
  lastSyncedAt,
  createdAt,
  lastSyncError,
  lastSyncedCommitSha,
  briefingCommitSha,
  riskReport,
  riskReportCommitSha,
  creditsRemaining = null,
  isAnalyzingRisks = false,
  riskError = null,
  riskErrorCode = null,
  onRunRiskAnalysis,
  languages,
  briefing,
  onNavigate,
  onOpenFile,
  githubUrl,
  onAskAI,
  onAskAIWithPrompt,
  isAskingAI,
  onSync,
  isSyncing,
  onOpenDetails,
  onRetryInsights,
  onRetryDetails,
  isPlaceholderData,
}: OverviewDashboardProps) {
  void projectId;

  const work = insights?.work;
  const insightsFailed = insightsError === true && insights === undefined;
  const servedWindow = insights?.days;
  const displayedWindow: ActivityWindow =
    servedWindow === 7 || servedWindow === 30 || servedWindow === 90
      ? servedWindow
      : window;
  const series = insights?.series ?? [];
  const recentCommits = insights?.recentCommits ?? [];
  const contributors = insights?.contributors ?? [];
  const commitsEmpty =
    !isInsightsLoading && !insightsFailed && recentCommits.length === 0;
  const contributorsEmpty =
    !isInsightsLoading && !insightsFailed && contributors.length === 0;
  const showLanguages = languages.length > 0;

  return (
    <div className="min-w-0 space-y-6">
      {isPlaceholderData && (
        <p role="status" className="sr-only">
          Loading the {window}-day view. Showing the previous {displayedWindow}
          -day period until it is ready.
        </p>
      )}

      {insightsError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-[var(--gv-radius-md)] border border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] px-4 py-2.5 text-sm"
        >
          <AlertCircle
            className="text-gv-amber size-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-foreground min-w-0 flex-1 text-xs">
            {insights
              ? "Insights could not be refreshed. Showing the last available data."
              : "Activity and work insights are unavailable. Repository details are still available."}
          </p>
          {onRetryInsights && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onRetryInsights}
              disabled={isInsightsFetching}
              className="h-7 rounded-[var(--gv-radius-md)] text-xs"
            >
              {isInsightsFetching ? "Retrying…" : "Try again"}
            </Button>
          )}
        </div>
      )}

      <RepositorySnapshot
        star={star}
        forks={forks}
        totalCommits={totalCommits}
        totalContributors={totalContributors}
        totalBranches={totalBranches}
        indexedFileCount={indexedFileCount}
        totalFileCount={totalFileCount}
        totalFiles={totalFiles}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        createdAt={createdAt}
        lastSyncError={lastSyncError}
        isLoading={isInsightsLoading}
        onOpenDetails={onOpenDetails}
      />

      {/* Full-width AI command center */}
      <AiIntelligenceStrip
        embeddingStatus={embeddingStatus}
        indexedFileCount={indexedFileCount}
        totalFileCount={totalFileCount}
        totalFiles={totalFiles}
        embeddingProgress={embeddingProgress}
        embeddingError={embeddingError}
        lastEmbeddingAttempt={lastEmbeddingAttempt}
        chunks={insights?.index?.chunks}
        tokens={insights?.index?.tokens ?? estimatedTokens}
        languages={languages}
        briefing={briefing}
        creditsRemaining={creditsRemaining}
        isLoading={isInsightsLoading && !embeddingStatus}
        onAskAI={onAskAI}
        onAskAIWithPrompt={onAskAIWithPrompt}
        isAskingAI={isAskingAI}
        onSync={onSync}
        isSyncing={isSyncing}
        onNavigate={onNavigate}
      />

      {/* 12-column bento: main intelligence cards (8 cols) + status card (4 cols) */}
      <div className="project-overview-layout">
        <div className="project-overview-main-col min-w-0">
          <div className="project-overview-bento">
            <div className="project-overview-bento-brief min-w-0">
              <RepoBriefingSection
                briefing={briefing}
                embeddingStatus={embeddingStatus}
                briefingCommitSha={briefingCommitSha}
                lastSyncedCommitSha={lastSyncedCommitSha}
                onRetry={onRetryDetails}
                onOpenFile={onOpenFile}
              />
            </div>
            <div className="project-overview-bento-risk min-w-0">
              <RiskAnalysisSection
                riskReport={riskReport}
                riskReportCommitSha={riskReportCommitSha}
                lastSyncedCommitSha={lastSyncedCommitSha}
                creditsRemaining={creditsRemaining}
                totalFiles={totalFiles}
                isRunning={isAnalyzingRisks}
                error={riskError}
                errorCode={riskErrorCode}
                onRunAnalysis={onRunRiskAnalysis}
                onSync={onSync}
                onOpenFile={onOpenFile}
              />
            </div>
          </div>

          <ActivityPanel
            series={series}
            prior={insights?.priorSeries}
            summary={insights?.totals}
            days={displayedWindow}
            requestedDays={window}
            lastActivityAt={insights?.lastActivityAt}
            onWindowChange={onWindowChange}
            onRefresh={onRetryInsights}
            onOpenCommits={onNavigate ? () => onNavigate("commits") : undefined}
            isLoading={isInsightsLoading}
            isFetching={isInsightsFetching}
            hasFailed={insightsFailed}
          />

          <div className="project-overview-bento">
            <div className="project-overview-bento-commits min-w-0">
              <section
                aria-labelledby="recent-activity-heading"
                className="project-overview-panel min-w-0"
              >
                {commitsEmpty ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center"
                        aria-hidden="true"
                      >
                        <GitCommitHorizontal className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <h2
                          id="recent-activity-heading"
                          className="text-foreground text-base font-semibold tracking-tight"
                        >
                          Recent commits
                        </h2>
                        <p className="text-muted-foreground mt-1 text-xs">
                          No synced commits yet
                        </p>
                      </div>
                    </div>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate("commits")}
                        className="text-foreground hover:text-[var(--ws-accent-text)] inline-flex shrink-0 items-center gap-1 text-xs font-medium transition-colors"
                      >
                        View commits
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center"
                          aria-hidden="true"
                        >
                          <GitCommitHorizontal className="size-4" />
                        </span>
                        <h2
                          id="recent-activity-heading"
                          className="text-foreground text-base font-semibold tracking-tight"
                        >
                          Recent commits
                        </h2>
                      </div>
                      {totalCommits != null && totalCommits > 0 && (
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {formatCount(totalCommits)} all time
                        </span>
                      )}
                    </div>
                    <RecentActivity
                      commits={recentCommits}
                      githubUrl={githubUrl}
                      isLoading={isInsightsLoading && !insights?.recentCommits}
                      hasFailed={insightsFailed}
                      onViewAll={
                        onNavigate ? () => onNavigate("commits") : undefined
                      }
                    />
                  </>
                )}
              </section>
            </div>

            <div className="project-overview-bento-meta min-w-0">
              <section
                aria-labelledby="contributors-heading"
                className="project-overview-panel min-w-0"
              >
                {contributorsEmpty ? (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center"
                        aria-hidden="true"
                      >
                        <Users className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <h2
                          id="contributors-heading"
                          className="text-foreground text-base font-semibold tracking-tight"
                        >
                          Contributors{" "}
                          <span className="text-muted-foreground font-mono text-xs font-normal">
                            {displayedWindow}d
                          </span>
                        </h2>
                        <p className="text-muted-foreground mt-1 text-xs">
                          No activity in {displayedWindow}d
                          {totalContributors != null && totalContributors > 0
                            ? ` · ${formatCount(totalContributors)} all time`
                            : ""}
                        </p>
                      </div>
                    </div>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate("team")}
                        className="text-foreground hover:text-[var(--ws-accent-text)] shrink-0 text-xs font-medium transition-colors"
                      >
                        View contributors
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <h2
                      id="contributors-heading"
                      className="mb-4 flex items-center gap-2.5 text-base font-semibold tracking-tight"
                    >
                      <span
                        className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center"
                        aria-hidden="true"
                      >
                        <Users className="size-4" />
                      </span>
                      <span>
                        Contributors{" "}
                        <span className="text-muted-foreground ml-1 font-mono text-xs font-normal">
                          {displayedWindow}d
                        </span>
                      </span>
                    </h2>
                    <TopContributors
                      totalCommitsInWindow={insights?.totals?.commitsInWindow}
                      totalContributors={totalContributors}
                      contributors={contributors}
                      windowLabel={`the last ${displayedWindow} days`}
                      isLoading={isInsightsLoading && !insights?.contributors}
                      hasFailed={insightsFailed}
                      onOpenTeam={
                        onNavigate ? () => onNavigate("team") : undefined
                      }
                    />
                  </>
                )}
              </section>

              {showLanguages && (
                <section
                  aria-labelledby="composition-heading"
                  className="project-overview-panel min-w-0"
                >
                  <h2
                    id="composition-heading"
                    className="mb-4 flex items-center gap-2.5 text-base font-semibold tracking-tight"
                  >
                    <span
                      className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center"
                      aria-hidden="true"
                    >
                      <Code2 className="size-4" />
                    </span>
                    <span>Languages</span>
                  </h2>
                  <Composition
                    languages={languages}
                    fileCounts={insights?.fileLanguages ?? []}
                  />
                </section>
              )}
            </div>
          </div>
        </div>

        {/* Sticky card answering "Is it up to date? What's in it?" */}
        <ReadinessPanel
          work={work}
          isWorkLoading={isInsightsLoading && !work}
          workFailed={insightsFailed}
          onNavigate={onNavigate}
          onOpenDetails={onOpenDetails}
          embeddingStatus={embeddingStatus}
          indexedFileCount={indexedFileCount}
          totalFileCount={totalFileCount}
          totalFiles={totalFiles}
          embeddingProgress={embeddingProgress}
          embeddingError={embeddingError}
          chunks={insights?.index?.chunks}
          tokens={insights?.index?.tokens ?? estimatedTokens}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          createdAt={createdAt}
          lastSyncError={lastSyncError}
          star={star}
          forks={forks}
          totalBranches={totalBranches}
          totalContributors={totalContributors}
          firstCommitAt={insights?.lifecycle?.firstCommitAt}
          lastActivityAt={insights?.lastActivityAt}
        />
      </div>
    </div>
  );
}
function pickFresherRiskReport(
  local: { report: RepoRiskReport; commitSha: string | null } | null,
  remote: RepoRiskReport | null | undefined,
  remoteCommitSha: string | null | undefined,
): { report: RepoRiskReport | null | undefined; commitSha: string | null | undefined } {
  if (!local) return { report: remote, commitSha: remoteCommitSha };
  if (!remote) return { report: local.report, commitSha: local.commitSha };
  const localTime = Date.parse(local.report.generatedAt ?? "");
  const remoteTime = Date.parse(remote.generatedAt ?? "");
  if (
    Number.isFinite(remoteTime) &&
    (!Number.isFinite(localTime) || remoteTime > localTime)
  ) {
    return { report: remote, commitSha: remoteCommitSha };
  }
  return { report: local.report, commitSha: local.commitSha };
}

function ConnectedOverviewDashboard(props: OverviewDashboardProps) {
  const { projectId, lastSyncedCommitSha, riskReport, riskReportCommitSha } =
    props;
  const utils = trpc.useUtils();
  const creditsQuery = trpc.project.getCredits.useQuery(undefined, {
    staleTime: 60 * 1000,
    enabled: Boolean(projectId),
  });
  const [riskError, setRiskError] = useState<{
    projectId: string | undefined;
    message: string;
    code: string | null;
  } | null>(null);
  const [latestRiskState, setLatestRiskState] = useState<{
    projectId: string | undefined;
    report: RepoRiskReport;
    commitSha: string | null;
  } | null>(null);

  const analyzeRisks = trpc.project.analyzeRisks.useMutation({
    retry: false,
    onSuccess: (result, variables) => {
      setRiskError((prev) =>
        prev?.projectId === variables.projectId ? null : prev,
      );
      setLatestRiskState({
        projectId: variables.projectId,
        report: result.report,
        commitSha: result.report.commitSha ?? lastSyncedCommitSha ?? null,
      });
      void utils.project.getDetails.invalidate({
        projectId: variables.projectId,
      });
      void utils.project.getCredits.invalidate();
      toast.success(
        result.cached
          ? "Loaded cached risk analysis"
          : "Risk analysis complete",
      );
    },
    onError: (err, variables) => {
      setRiskError({
        projectId: variables.projectId,
        message: err.message || "Couldn’t run risk analysis right now.",
        code: err.data?.code ?? null,
      });
      void utils.project.getCredits.invalidate();
    },
  });

  const scopedRiskState =
    latestRiskState?.projectId === projectId ? latestRiskState : null;
  const chosenRisk = pickFresherRiskReport(
    scopedRiskState,
    riskReport,
    riskReportCommitSha,
  );
  const scopedRiskError = riskError?.projectId === projectId ? riskError : null;
  const isAnalyzingForProject =
    analyzeRisks.isPending && analyzeRisks.variables?.projectId === projectId;
  const creditsRemaining =
    typeof creditsQuery.data === "number" ? creditsQuery.data : null;

  return (
    <OverviewDashboard
      {...props}
      riskReport={chosenRisk.report}
      riskReportCommitSha={chosenRisk.commitSha}
      creditsRemaining={props.creditsRemaining ?? creditsRemaining}
      isAnalyzingRisks={props.isAnalyzingRisks ?? isAnalyzingForProject}
      riskError={props.riskError ?? scopedRiskError?.message ?? null}
      riskErrorCode={props.riskErrorCode ?? scopedRiskError?.code ?? null}
      onRunRiskAnalysis={
        props.onRunRiskAnalysis ??
        (projectId
          ? (force) => {
              setRiskError(null);
              analyzeRisks.mutate({ projectId, force });
            }
          : undefined)
      }
    />
  );
}

export { OverviewDashboard };
export default memo(ConnectedOverviewDashboard);
