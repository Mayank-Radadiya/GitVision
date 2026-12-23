"use client";

import { memo } from "react";
import { RefreshCw, AlertCircle } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { formatCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { LanguageEntry, RepoBriefing } from "@/db/schema";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { AiIntelligenceStrip } from "./ai-intelligence-strip";
import {
  ActivityPanel,
  ActivityWindowControl,
  type ActivityWindow,
} from "./activity-panel";
import { MetricStrip, type MetricStripData } from "./metric-strip";
import { ReadinessPanel } from "./readiness-panel";
import { type WorkSummary } from "./work-items";
import { Composition } from "./composition";
import { TopContributors, type ContributorRowData } from "./top-contributors";
import { RepoBriefingSection } from "./repo-briefing";
import { RecentActivity, type RecentCommit } from "./recent-activity";
import { PanelHeading } from "../workspace-ui";

const utcShortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const utcDateWithYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function formatUtcShortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.getUTCFullYear() === new Date().getUTCFullYear()
    ? utcShortDate.format(date)
    : utcDateWithYear.format(date);
}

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
    totalCommits,
    commitsInWindow: insights?.totals?.commitsInWindow,
    priorWindowCommits: insights?.totals?.priorWindowCommits,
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
  const showBriefingCard = !briefing || hasExtendedBriefing;

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="text-foreground shrink-0 text-sm font-semibold tracking-tight">
            Project overview
          </h2>
          <span className="text-[var(--ws-subtle)] hidden truncate font-mono text-[11px] lg:inline">
            {displayedWindow}d activity · all-time totals labeled
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ActivityWindowControl days={window} onChange={onWindowChange} />
          {onRetryInsights && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onRetryInsights}
              disabled={isInsightsFetching}
              aria-label="Refresh project insights"
              title="Refresh project insights"
              className="text-muted-foreground hover:text-foreground size-8 rounded-lg transition-all duration-150 active:scale-95"
            >
              <RefreshCw
                className={cn(
                  "size-3.5",
                  isInsightsFetching &&
                    "animate-spin motion-reduce:animate-none",
                )}
                aria-hidden="true"
              />
            </Button>
          )}
        </div>
      </div>

      {isPlaceholderData && (
        <p role="status" className="sr-only">
          Loading the {window}-day view. Showing the previous {displayedWindow}
          -day period until it is ready.
        </p>
      )}

      {insightsError && (
        <div
          role="alert"
          className="border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm"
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

      <div
        className="overview-enter"
        style={{ "--enter-i": 0 } as React.CSSProperties}
      >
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
      </div>

      <div
        className="overview-enter"
        style={{ "--enter-i": 1 } as React.CSSProperties}
      >
        <MetricStrip
          data={metricData}
          isLoading={isInsightsLoading}
          onNavigate={onNavigate}
        />
      </div>

      <div
        className="overview-row overview-enter"
        style={{ "--enter-i": 2 } as React.CSSProperties}
      >
        <div
          aria-busy={isInsightsFetching}
          className="overview-panel flex min-w-0 flex-col justify-between p-5"
        >
          <ActivityPanel
            series={series}
            prior={insights?.priorSeries}
            summary={insights?.totals}
            days={displayedWindow}
            onWindowChange={onWindowChange}
            onSync={onSync}
            isSyncing={isSyncing}
            onOpenCommits={onNavigate ? () => onNavigate("commits") : undefined}
            showWindowControl={false}
            isLoading={isInsightsLoading}
            isFetching={isInsightsFetching}
            hasFailed={insightsFailed}
          />
          {series.length > 0 && !insightsFailed && !isInsightsLoading && (
            <p className="text-[var(--ws-subtle)] mt-3 font-mono text-[10px]">
              {formatUtcShortDate(series[0]!.date)} –{" "}
              {formatUtcShortDate(series[series.length - 1]!.date)} · synced
              history · daily totals in UTC
            </p>
          )}
        </div>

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
          spanDays={insights?.lifecycle?.spanDays}
        />
      </div>

      <div
        className="overview-secondary overview-enter"
        style={{ "--enter-i": 3 } as React.CSSProperties}
      >
        <section
          aria-labelledby="recent-activity-heading"
          className="overview-panel flex min-w-0 flex-col p-5"
        >
          <PanelHeading
            id="recent-activity-heading"
            title="Recent commits"
            description={
              totalCommits == null
                ? "Latest changes in the synced history"
                : `${formatCount(totalCommits)} repository commits reported by GitHub · all time`
            }
          />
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
          className="overview-panel flex min-w-0 flex-col p-5"
        >
          <PanelHeading
            id="contributors-heading"
            title="Contributors"
            description={`${totalContributors == null ? "All-time count unavailable" : `${formatCount(totalContributors)} all time`} · activity over ${displayedWindow}d`}
          />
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

      <div
        className={cn(
          "overview-context overview-enter",
          !showBriefingCard && "overview-context-single",
        )}
        style={{ "--enter-i": 4 } as React.CSSProperties}
      >
        <section
          aria-labelledby="composition-heading"
          className="overview-panel min-w-0 p-5"
        >
          <PanelHeading
            id="composition-heading"
            title="Languages"
            description="Repository composition and stored source files"
          />
          <Composition
            languages={languages}
            fileCounts={insights?.fileLanguages ?? []}
          />
        </section>

        {showBriefingCard && (
          <RepoBriefingSection
            briefing={briefing}
            embeddingStatus={embeddingStatus}
            hideSummary={Boolean(briefing?.summary)}
            className="overview-panel rounded-xl"
          />
        )}
      </div>
    </div>
  );
}
export { OverviewDashboard };
export default memo(OverviewDashboard);
