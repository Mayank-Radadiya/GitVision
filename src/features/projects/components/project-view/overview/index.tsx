"use client";

import { memo } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { formatCount } from "@/shared/lib/format";
import type { LanguageEntry, RepoBriefing } from "@/db/schema";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { AiIntelligenceStrip } from "./ai-intelligence-strip";
import { ActivityPanel, type ActivityWindow } from "./activity-panel";
import { MetricStrip, type MetricStripData } from "./metric-strip";
import { ReadinessPanel } from "./readiness-panel";
import { type WorkSummary } from "./work-items";
import { Composition } from "./composition";
import { TopContributors, type ContributorRowData } from "./top-contributors";
import { RepoBriefingSection } from "./repo-briefing";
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
  githubUrl?: string;
  onAskAI?: () => void;
  onAskAIWithPrompt?: (prompt: string) => void;
  isAskingAI?: boolean;
  onSync?: () => void;
  isSyncing?: boolean;
  onOpenDetails?: () => void;
  onRetryInsights?: () => void;
  isPlaceholderData?: boolean;
  insights: OverviewInsights | undefined;
  isInsightsLoading: boolean;
  isInsightsFetching: boolean;
  /**
   * The insights aggregate failed. It is kept separate from "no insights yet"
   * because the two degrade very differently: `project.getDetails` succeeded, so
   * index health, the briefing and the repository vitals are all still true and
   * still worth showing. Only the insight-derived bands go dark.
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
  lastSyncedAt?: Date | string | null;
  languages: LanguageEntry[];
  briefing: RepoBriefing | null | undefined;

  onNavigate?: (tab: ProjectTab) => void;
}

function OverviewDashboard({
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
  lastSyncedAt,
  languages,
  briefing,
  onNavigate,
  githubUrl,
  onAskAI,
  onAskAIWithPrompt,
  isAskingAI,
  onSync,
  isSyncing,
  onOpenDetails,
  onRetryInsights,
  isPlaceholderData,
}: OverviewDashboardProps) {
  const work = insights?.work;
  const insightsFailed = insightsError === true && insights === undefined;
  const servedWindow = insights?.days;
  const displayedWindow: ActivityWindow =
    servedWindow === 7 || servedWindow === 30 || servedWindow === 90
      ? servedWindow
      : window;
  const series = insights?.series ?? [];
  const metricData: MetricStripData = {
    commitsInWindow: insights?.totals?.commitsInWindow,
    days: displayedWindow,
    totalFiles,
    indexedFiles: indexedFileCount,
    work,
  };
  const hasExtendedBriefing = Boolean(
    briefing &&
    (briefing.techStack.length > 0 ||
      briefing.description ||
      briefing.architecture ||
      briefing.keyComponents.length > 0),
  );
  const showLanguages = languages.length > 0;

  return (
    <div className="min-w-0 space-y-4">
      {isPlaceholderData && (
        <p role="status" className="sr-only">
          Loading the {window}-day view. Showing the previous {displayedWindow}
          -day period until it is ready.
        </p>
      )}

      {insightsError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] px-4 py-3 text-sm"
        >
          <AlertCircle
            className="text-gv-amber size-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-foreground min-w-0 flex-1 text-xs sm:text-sm">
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
            >
              {isInsightsFetching ? "Retrying…" : "Try again"}
            </Button>
          )}
        </div>
      )}

      <AiIntelligenceStrip
        embeddingStatus={embeddingStatus}
        indexedFileCount={indexedFileCount}
        totalFileCount={totalFileCount}
        totalFiles={totalFiles}
        embeddingProgress={embeddingProgress}
        embeddingError={embeddingError}
        lastEmbeddingAttempt={lastEmbeddingAttempt}
        lastSyncedAt={lastSyncedAt}
        chunks={insights?.index?.chunks}
        tokens={insights?.index?.tokens ?? estimatedTokens}
        languages={languages}
        briefing={briefing}
        isLoading={isInsightsLoading && !embeddingStatus}
        onAskAI={onAskAI}
        onAskAIWithPrompt={onAskAIWithPrompt}
        isAskingAI={isAskingAI}
        onSync={onSync}
        isSyncing={isSyncing}
        onNavigate={onNavigate}
      />

      <MetricStrip
        data={metricData}
        isLoading={isInsightsLoading}
        onNavigate={onNavigate}
      />

      <div className="project-overview-main">
        <ActivityPanel
          series={series}
          prior={insights?.priorSeries}
          summary={insights?.totals}
          days={displayedWindow}
          requestedDays={window}
          onWindowChange={onWindowChange}
          onRefresh={onRetryInsights}
          onOpenCommits={onNavigate ? () => onNavigate("commits") : undefined}
          isLoading={isInsightsLoading}
          isFetching={isInsightsFetching}
          hasFailed={insightsFailed}
        />

        <ReadinessPanel
          work={work}
          isWorkLoading={isInsightsLoading && !work}
          workFailed={insightsFailed}
          onNavigate={onNavigate}
          onOpenDetails={onOpenDetails}
          star={star}
          forks={forks}
          totalBranches={totalBranches}
          totalContributors={totalContributors}
          firstCommitAt={insights?.lifecycle?.firstCommitAt}
          lastActivityAt={insights?.lastActivityAt}
        />
      </div>

      <div className="project-overview-secondary">
        <section
          aria-labelledby="recent-activity-heading"
          className="project-overview-card min-w-0 p-4 sm:p-5"
        >
          <h2
            id="recent-activity-heading"
            className="text-base font-semibold tracking-tight"
          >
            Recent commits
          </h2>
          <p className="text-muted-foreground mt-1 mb-3 text-xs">
            {totalCommits == null
              ? "Latest changes in the synced history"
              : `${formatCount(totalCommits)} repository commits reported by GitHub, all time`}
          </p>
          <RecentActivity
            commits={insights?.recentCommits ?? []}
            githubUrl={githubUrl}
            isLoading={isInsightsLoading && !insights?.recentCommits}
            hasFailed={insightsFailed}
            onViewAll={onNavigate ? () => onNavigate("commits") : undefined}
          />
        </section>

        <section
          aria-labelledby="contributors-heading"
          className="project-overview-card min-w-0 p-4 sm:p-5"
        >
          <h2
            id="contributors-heading"
            className="mb-3 text-base font-semibold tracking-tight"
          >
            Contributors{" "}
            <span className="text-muted-foreground ml-1 font-mono text-xs font-normal">
              {displayedWindow}d
            </span>
          </h2>
          <TopContributors
            totalCommitsInWindow={insights?.totals?.commitsInWindow}
            totalContributors={totalContributors}
            contributors={insights?.contributors ?? []}
            windowLabel={`the last ${displayedWindow} days`}
            isLoading={isInsightsLoading && !insights?.contributors}
            hasFailed={insightsFailed}
            onOpenTeam={onNavigate ? () => onNavigate("team") : undefined}
          />
        </section>
      </div>

      {(showLanguages || hasExtendedBriefing) && (
        <div className="project-overview-secondary">
          {showLanguages && (
            <section
              aria-labelledby="composition-heading"
              className="project-overview-card min-w-0 p-4 sm:p-5"
            >
              <h2
                id="composition-heading"
                className="mb-3 text-base font-semibold tracking-tight"
              >
                Languages
              </h2>
              <Composition
                languages={languages}
                fileCounts={insights?.fileLanguages ?? []}
              />
            </section>
          )}
          {hasExtendedBriefing && (
            <RepoBriefingSection
              briefing={briefing}
              embeddingStatus={embeddingStatus}
              hideSummary={Boolean(briefing?.summary)}
              className="project-overview-card"
            />
          )}
        </div>
      )}
    </div>
  );
}
export { OverviewDashboard };
export default memo(OverviewDashboard);
