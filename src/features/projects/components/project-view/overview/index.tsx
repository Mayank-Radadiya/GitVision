"use client";

import dynamic from "next/dynamic";
import { ChevronDown, BookOpen } from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { safeExternalUrl } from "@/shared/lib/url";
import type { ProjectTab } from "@/features/projects/types/project.types";
import type {
  OverviewShell,
  OverviewSections,
} from "@/features/projects/types/overview.types";
import type { Widget } from "@/features/projects/hooks/use-overview";
import type { WorkspaceProject } from "../workspace-types";
import { AiIntelligenceStrip } from "./ai-intelligence-strip";
import { ActivityPanel, type ActivityWindow } from "./activity-panel";
import { MetricStrip } from "./metric-strip";
import { RepositorySnapshot } from "./repository-snapshot";
import { Panel } from "./widget";

const Reports = dynamic(() => import("./reports"), {
  loading: () => <Skeleton className="h-32 w-full" />,
});
export type OverviewDashboardProps = {
  [K in keyof OverviewSections]: Widget<OverviewSections[K]>;
} & {
  shell: OverviewShell;
  window: ActivityWindow;
  onWindowChange: (days: ActivityWindow) => void;
  onNavigate: (tab: ProjectTab) => void;
  onAskAIWithPrompt?: (prompt: string) => void;
  isAskingAI?: boolean;
  indexUnavailable?: boolean;
  onSync?: () => void;
  isSyncing?: boolean;
  onOpenDetails?: () => void;
  onOpenFile?: (
    path: string,
    line?: number | null,
    endLine?: number | null,
  ) => void;
  creditsRemaining?: number | null;
  project?: WorkspaceProject;
  reportsOpen?: boolean;
  setReportsOpen?: (open: boolean) => void;
  onRetryDetails?: () => void;
  detailsFailed?: boolean;
};

function dated(start: string, counts: number[]) {
  const date = Date.parse(start);
  return counts.map((commits, i) => ({
    commits,
    date: new Date(date + i * 86400000).toISOString().slice(0, 10),
  }));
}

export function OverviewDashboard(props: OverviewDashboardProps) {
  const {
    shell,
    activity,
    snapshot,
    coverage,
    onNavigate,
    window: days,
  } = props;
  const url = safeExternalUrl(shell.githubUrl, { stripGitSuffix: true });
  return (
    <div className="overview-body">
      <Panel
        label="index coverage"
        source={coverage}
        fallback={<Skeleton className="overview-ai-loading" />}
      >
        {(c) => (
          <AiIntelligenceStrip
            coverage={c}
            unavailable={props.indexUnavailable}
            embeddingProgress={shell.progress}
            languages={[]}
            creditsRemaining={props.creditsRemaining}
            onAskAIWithPrompt={props.onAskAIWithPrompt}
            isAskingAI={props.isAskingAI}
            onSync={props.onSync}
            isSyncing={props.isSyncing}
          />
        )}
      </Panel>
      <MetricStrip {...props} />
      <div className="project-overview-layout">
        <div className="project-overview-main-col">
          <Panel
            label="commit activity"
            source={activity}
            fallback={<Skeleton className="h-48 w-full" />}
          >
            {(a) => (
              <>
                {a.days !== days && (
                  <p
                    role="status"
                    className={
                      activity.failed
                        ? "text-muted-foreground text-xs"
                        : "sr-only"
                    }
                  >
                    {activity.failed ? "Couldn’t load" : "Loading"} the {days}
                    -day view. Showing the {a.days}-day view.
                  </p>
                )}
                <ActivityPanel
                  series={dated(a.currentStart, a.series)}
                  prior={dated(a.previousStart, a.priorSeries)}
                  summary={{ ...a.totals, deltaPercent: a.deltaPercent }}
                  incomplete={a.incomplete}
                  days={a.days}
                  requestedDays={days}
                  now={new Date(a.currentEnd)}
                  lastActivityAt={a.lastActivityAt}
                  onWindowChange={props.onWindowChange}
                  onRefresh={activity.retry}
                  onOpenCommits={() => onNavigate("commits")}
                  isFetching={activity.fetching}
                />
              </>
            )}
          </Panel>
          <Panel
            compact
            label="recent commits"
            source={snapshot}
            fallback={null}
          >
            {(s) =>
              s.recent.length > 1 &&
              (coverage.data?.storedFiles ?? 0) > 1 &&
              url ? (
                <section className="project-overview-panel overview-recent">
                  <h2>
                    Recent commits
                    <button
                      className="overview-link"
                      onClick={() => onNavigate("commits")}
                    >
                      View history
                    </button>
                  </h2>
                  {s.recent.map((commit) => (
                    <a
                      href={`${url}/commit/${encodeURIComponent(commit.hash)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      key={commit.hash}
                    >
                      <code>{commit.hash.slice(0, 7)}</code>
                      <span>{commit.message}</span>
                      <time
                        dateTime={commit.date}
                        title={new Date(commit.date).toUTCString()}
                      >
                        {commit.date.slice(0, 10)}
                      </time>
                    </a>
                  ))}
                </section>
              ) : null
            }
          </Panel>
          <div className="overview-disclosure">
            <button
              type="button"
              aria-expanded={!!props.reportsOpen}
              onClick={() => props.setReportsOpen?.(!props.reportsOpen)}
            >
              <BookOpen size={16} aria-hidden="true" />
              Repository briefing and risk analysis
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {props.reportsOpen &&
              (props.project ? (
                <Reports {...props} project={props.project} />
              ) : (
                !props.detailsFailed && <Skeleton className="h-32 w-full" />
              ))}
          </div>
        </div>
        <RepositorySnapshot {...props} />
      </div>
    </div>
  );
}
export default OverviewDashboard;
