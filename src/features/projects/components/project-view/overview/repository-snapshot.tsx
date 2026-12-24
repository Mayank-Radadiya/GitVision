"use client";
import {
  ArrowUpRight,
  CircleDot,
  GitPullRequest,
  Code2,
  ChevronRight,
} from "lucide-react";
import { formatCount } from "@/shared/lib/format";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Panel } from "./widget";
import type { OverviewDashboardProps } from "./index";

const date = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export function RepositorySnapshot({
  shell,
  backlog,
  snapshot,
  onNavigate,
  onOpenDetails,
}: Pick<
  OverviewDashboardProps,
  "shell" | "backlog" | "snapshot" | "onNavigate" | "onOpenDetails"
>) {
  return (
    <aside
      className="project-overview-side project-overview-panel"
      aria-label="Backlog and repository snapshot"
    >
      <h2>
        Backlog <span className="overview-scope">All synced records</span>
      </h2>
      <Panel
        source={backlog}
        label="backlog"
        fallback={<Skeleton className="h-24 w-full" />}
      >
        {(b) => (
          <div className="overview-backlog">
            {(
              [
                ["issues", "Issues", CircleDot, b.openIssues, b.closedIssues],
                [
                  "pull-requests",
                  "Pull requests",
                  GitPullRequest,
                  b.openPullRequests,
                  b.closedPullRequests,
                ],
              ] as const
            ).map(([tab, label, Icon, open, closed]) => (
              <button
                key={tab}
                type="button"
                onClick={() => onNavigate(tab)}
                aria-label={`${label}: ${open} open, ${closed} closed`}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
                <span>{formatCount(open)} open</span>
                <span>{formatCount(closed)} closed</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </Panel>
      <h2>
        Repository snapshot{" "}
        <button onClick={onOpenDetails} className="overview-link">
          Details
        </button>
      </h2>
      <Panel
        source={snapshot}
        label="repository details"
        fallback={<Skeleton className="my-3 h-28 w-full" />}
      >
        {(s) => (
          <dl className="overview-facts">
            {shell.primaryLanguage && (
              <div>
                <dt>Language at import</dt>
                <dd>{shell.primaryLanguage}</dd>
              </div>
            )}
            {s.fileLanguages.length > 0 && (
              <div>
                <dt>Stored files</dt>
                <dd>
                  {s.fileLanguages.map(({ language, files }) => (
                    <span key={language}>
                      {language} × {formatCount(files)}
                    </span>
                  ))}
                </dd>
              </div>
            )}
            {s.recordedAuthors > 0 && (
              <div>
                <dt>Recorded authors</dt>
                <dd>
                  <button
                    className="overview-link"
                    onClick={() => onNavigate("team")}
                  >
                    {formatCount(s.recordedAuthors)}
                  </button>
                </dd>
              </div>
            )}
            {s.lastCommitAt && (
              <div>
                <dt>Last recorded commit</dt>
                <dd>
                  <time
                    dateTime={s.lastCommitAt}
                    title={new Date(s.lastCommitAt).toUTCString()}
                  >
                    {date.format(new Date(s.lastCommitAt))}
                  </time>
                </dd>
              </div>
            )}
          </dl>
        )}
      </Panel>
      <button
        type="button"
        className="overview-code"
        onClick={() => onNavigate("files")}
      >
        <Code2 aria-hidden="true" size={16} />
        Open code viewer
        <ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </aside>
  );
}
