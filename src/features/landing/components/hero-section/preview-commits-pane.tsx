"use client";

import { GitCommitHorizontal } from "lucide-react";
import { WEEKLY_ACTIVITY, type PreviewCommit } from "./preview-data";

interface PreviewCommitsPaneProps {
  commits: ReadonlyArray<PreviewCommit>;
  activeCommit: PreviewCommit;
  onSelectCommit: (commitId: string) => void;
}

const MAX_COMMITS = Math.max(...WEEKLY_ACTIVITY.map((d) => d.commits), 1);

export function PreviewCommitsPane({
  commits,
  activeCommit,
  onSelectCommit,
}: PreviewCommitsPaneProps) {
  const totalCommits = WEEKLY_ACTIVITY.reduce((sum, d) => sum + d.commits, 0);

  return (
    <div className="grid min-w-0 lg:min-h-[388px] lg:grid-cols-[minmax(0,290px)_minmax(0,1fr)]">
      {/* Commit list + compact 7-day sparkline */}
      <div className="border-border bg-card flex min-w-0 flex-col border-b lg:border-r lg:border-b-0">
        <div className="border-border flex h-11 items-center justify-between border-b px-4">
          <span className="text-foreground flex items-center gap-2 font-sans text-xs font-medium">
            <GitCommitHorizontal
              aria-hidden="true"
              className="size-3.5 text-[var(--hero-accent)]"
            />
            Recent commits
          </span>
          <span className="text-muted-foreground font-mono text-[10.5px]">
            main
          </span>
        </div>

        <div className="divide-border flex flex-col divide-y">
          {commits.map((commit) => {
            const isActive = commit.id === activeCommit.id;
            return (
              <button
                key={commit.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectCommit(commit.id)}
                className={`flex min-h-11 w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors duration-150 ${
                  isActive
                    ? "bg-[var(--hero-accent-muted)] shadow-[inset_2px_0_0_var(--hero-accent)]"
                    : "hover:bg-[var(--hero-surface-elevated)]"
                }`}
              >
                <span className="text-foreground line-clamp-1 font-sans text-[12px] font-medium">
                  {commit.title}
                </span>
                <div className="text-muted-foreground flex items-center gap-2 font-mono text-[10px]">
                  <span
                    aria-hidden="true"
                    className="border-border bg-[var(--hero-surface-elevated)] text-foreground inline-flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold"
                  >
                    {commit.authorInitial}
                  </span>
                  <span
                    className={
                      isActive ? "font-semibold text-[var(--hero-accent)]" : ""
                    }
                  >
                    {commit.sha}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{commit.timeAgo}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 tabular-nums">
                    <span className="hero-diff-add font-semibold">
                      +{commit.additions}
                    </span>
                    <span className="hero-diff-remove font-semibold">
                      −{commit.deletions}
                    </span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* 7-day commit activity sparkline aligned with CommitChart */}
        <div className="border-border mt-auto border-t px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between font-mono text-[10px]">
            <span className="text-muted-foreground uppercase tracking-[0.1em]">
              7-day activity
            </span>
            <span className="text-foreground tabular-nums">
              {totalCommits} commits
            </span>
          </div>
          <div
            className="flex h-16 items-end gap-1.5"
            aria-label={`Weekly commit activity: ${totalCommits} commits across 7 days`}
          >
            {WEEKLY_ACTIVITY.map((point, index) => {
              const height = Math.max((point.commits / MAX_COMMITS) * 100, 14);
              const isHighlighted = index === activeCommit.dayIndex;
              return (
                <div
                  key={point.day}
                  title={`${point.day}: ${point.commits} commits`}
                  className="flex h-full flex-1 flex-col items-center gap-1"
                >
                  <div className="flex min-h-0 w-full flex-1 items-end">
                    <div
                      data-testid={`sparkline-bar-${index}`}
                      data-commits={point.commits}
                      className="w-full rounded-sm transition-colors duration-150"
                      style={{
                        height: `${height}%`,
                        backgroundColor: isHighlighted
                          ? "var(--hero-accent-soft)"
                          : "var(--hero-border-strong)",
                        opacity: isHighlighted ? 1 : 0.55,
                      }}
                    />
                  </div>
                  <span
                    className={`shrink-0 font-mono text-[9px] leading-3 ${
                      isHighlighted
                        ? "font-semibold text-[var(--hero-accent)]"
                        : "text-muted-foreground"
                    }`}
                  >
                    {point.day.slice(0, 1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Primer-style diff viewer + concise summary */}
      <div className="bg-[var(--hero-surface-inset)] flex min-w-0 flex-col">
        <div className="border-border bg-card flex h-11 items-center justify-between gap-2 border-b px-4 font-mono text-[11px]">
          <span className="text-foreground truncate font-medium">
            {activeCommit.filePath}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-[10.5px] tabular-nums">
            <span className="hero-diff-add font-semibold">
              +{activeCommit.additions}
            </span>
            <span className="hero-diff-remove font-semibold">
              −{activeCommit.deletions}
            </span>
          </span>
        </div>

        <div className="border-border/70 bg-card/60 border-b px-4 py-2.5">
          <p className="text-foreground text-xs leading-5">
            {activeCommit.summary}
          </p>
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto py-3">
          <pre className="font-mono text-[11px] leading-[23px] sm:text-[11.5px]">
            <code>
              {activeCommit.diff.map((line, index) => (
                <span
                  key={`${activeCommit.id}-${index}`}
                  className={`block min-w-max pr-4 pl-3 ${
                    line.kind === "add"
                      ? "hero-line-add"
                      : line.kind === "remove"
                        ? "hero-line-remove"
                        : ""
                  }`}
                >
                  <span className="hero-syntax-lineno mr-2 inline-block w-5 text-right select-none tabular-nums">
                    {line.oldNum ?? ""}
                  </span>
                  <span className="hero-syntax-lineno mr-2.5 inline-block w-5 text-right select-none tabular-nums">
                    {line.newNum ?? ""}
                  </span>
                  <span
                    className={`mr-2 inline-block w-2.5 select-none font-semibold ${
                      line.kind === "add"
                        ? "hero-diff-add"
                        : line.kind === "remove"
                          ? "hero-diff-remove"
                          : "hero-syntax-lineno"
                    }`}
                  >
                    {line.kind === "add"
                      ? "+"
                      : line.kind === "remove"
                        ? "−"
                        : " "}
                  </span>
                  <span className="hero-syntax-plain">{line.text}</span>
                  {"\n"}
                </span>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}
