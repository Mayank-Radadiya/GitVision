"use client";
import {
  ArrowUpRight,
  CircleDot,
  Files,
  GitCommitHorizontal,
  GitPullRequest,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatCount } from "@/shared/lib/format";
import type { OverviewDashboardProps } from "./index";
import { Panel } from "./widget";

function Metric({
  label,
  Icon,
  onClick,
  children,
}: {
  label: string;
  Icon: LucideIcon;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className="project-overview-metric">
      <span>
        <Icon aria-hidden="true" size={16} />
        {label}
        <ArrowUpRight aria-hidden="true" size={14} />
      </span>
      <span>{children}</span>
    </button>
  );
}
function Value({ count, scope }: { count: number; scope: string }) {
  return (
    <>
      <strong data-zero={count === 0}>{formatCount(count)}</strong>
      <span className="overview-scope">{scope}</span>
    </>
  );
}
export function MetricStrip({
  activity,
  backlog,
  coverage,
  onNavigate,
}: Pick<
  OverviewDashboardProps,
  "activity" | "backlog" | "coverage" | "onNavigate"
>) {
  return (
    <div
      role="group"
      aria-label="Project metrics"
      className="project-overview-metrics"
    >
      <Metric
        label="Commits"
        Icon={GitCommitHorizontal}
        onClick={() => onNavigate("commits")}
      >
        <Panel compact source={activity} label="activity">
          {(a) => (
            <Value count={a.totals.commitsInWindow} scope={`${a.days}d`} />
          )}
        </Panel>
      </Metric>
      <Metric
        label="Open pull requests"
        Icon={GitPullRequest}
        onClick={() => onNavigate("pull-requests")}
      >
        <Panel compact source={backlog} label="pull requests">
          {(b) => <Value count={b.openPullRequests} scope="All time" />}
        </Panel>
      </Metric>
      <Metric
        label="Open issues"
        Icon={CircleDot}
        onClick={() => onNavigate("issues")}
      >
        <Panel compact source={backlog} label="issues">
          {(b) => <Value count={b.openIssues} scope="All time" />}
        </Panel>
      </Metric>
      <Metric
        label="Searchable files"
        Icon={Files}
        onClick={() => onNavigate("files")}
      >
        <Panel compact source={coverage} label="coverage">
          {(c) => <Value count={c.indexedFiles} scope="Snapshot" />}
        </Panel>
      </Metric>
    </div>
  );
}
