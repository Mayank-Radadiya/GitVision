"use client";

import { memo } from "react";
import { AlertTriangle, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import type { RepoRiskReport, RepoRiskSeverity } from "@/db/schema";
import { RISK_ANALYSIS_COST } from "@/src/lib/credits-constants";
import { formatDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { CitationLink } from "./citation-link";

const SEVERITY_ORDER: Record<RepoRiskSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const SEVERITY_STYLE: Record<
  RepoRiskSeverity,
  { label: string; badge: string }
> = {
  high: {
    label: "High",
    badge: "border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] text-gv-ember",
  },
  medium: {
    label: "Medium",
    badge:
      "border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] text-gv-amber",
  },
  low: {
    label: "Low",
    badge: "border-border bg-[var(--ws-surface-inset)] text-muted-foreground",
  },
};

function creditLabel(cost: number): string {
  return `${cost} ${cost === 1 ? "credit" : "credits"}`;
}

export interface RiskAnalysisSectionProps {
  riskReport: RepoRiskReport | null | undefined;
  riskReportCommitSha?: string | null;
  lastSyncedCommitSha?: string | null;
  creditsRemaining?: number | null;
  totalFiles?: number | null;
  isRunning?: boolean;
  error?: string | null;
  errorCode?: string | null;
  onRunAnalysis?: (force: boolean) => void;
  onSync?: () => void;
  onOpenFile?: (
    path: string,
    line?: number | null,
    endLine?: number | null,
  ) => void;
  className?: string;
}

function RiskAnalysisSection({
  riskReport,
  riskReportCommitSha,
  lastSyncedCommitSha,
  creditsRemaining = null,
  totalFiles = null,
  isRunning = false,
  error = null,
  errorCode = null,
  onRunAnalysis,
  onSync,
  onOpenFile,
  className,
}: RiskAnalysisSectionProps) {
  const costText = creditLabel(RISK_ANALYSIS_COST);
  const insufficientCredits =
    (creditsRemaining !== null && creditsRemaining < RISK_ANALYSIS_COST) ||
    (errorCode === "FORBIDDEN" && creditsRemaining === null);
  const noFiles = totalFiles === 0;
  const canRun =
    Boolean(onRunAnalysis) && !isRunning && !insufficientCredits && !noFiles;

  const isUpToDate = Boolean(
    riskReport &&
      lastSyncedCommitSha &&
      riskReportCommitSha &&
      riskReportCommitSha === lastSyncedCommitSha,
  );
  const isOutdated = Boolean(
    riskReport &&
      lastSyncedCommitSha &&
      riskReportCommitSha !== lastSyncedCommitSha,
  );

  const sortedRisks = riskReport
    ? [...riskReport.risks].sort(
        (a, b) =>
          (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3),
      )
    : [];

  const canRetryError =
    error &&
    errorCode !== "FORBIDDEN" &&
    errorCode !== "PRECONDITION_FAILED";

  return (
    <section
      aria-labelledby="potential-risks-heading"
      className={cn("project-overview-panel min-w-0", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center" aria-hidden="true">
              <ShieldAlert className="size-4" />
            </span>
            <h2
              id="potential-risks-heading"
              className="text-foreground text-base font-semibold tracking-tight"
            >
              Potential risks
            </h2>
            <span className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground rounded-[var(--gv-radius-sm)] border px-1.5 py-0.5 font-mono text-[10px] font-medium">
              AI suggestions
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            On-demand review of sampled source files ({costText}). Not a
            security audit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {creditsRemaining !== null && (
            <span className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground rounded-full border px-2.5 py-1 font-mono text-[11px] tabular-nums">
              {creditLabel(creditsRemaining)} left
            </span>
          )}
          {onRunAnalysis && (
            <Button
              variant={riskReport ? "outline" : "default"}
              size="sm"
              disabled={!canRun}
              onClick={() => onRunAnalysis(Boolean(isUpToDate))}
              className="h-8 rounded-[var(--gv-radius-md)] text-xs transition-colors duration-150 motion-reduce:transition-none"
            >
              {isRunning ? (
                <Loader2
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
              {isRunning
                ? "Analyzing…"
                : riskReport
                  ? `Re-run (${costText})`
                  : `Run analysis (${costText})`}
            </Button>
          )}
        </div>
      </div>

      {isRunning && (
        <div
          role="status"
          className="text-muted-foreground border-border bg-[var(--ws-surface-inset)] mt-3 flex items-center gap-2 rounded-[var(--gv-radius-md)] border px-3 py-2.5 text-xs"
        >
          <Loader2
            className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>
            Analyzing sampled source files for potential risks. Failed runs are
            automatically refunded.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] mt-3 flex flex-wrap items-center gap-3 rounded-[var(--gv-radius-md)] border px-3 py-2.5 text-xs"
        >
          <AlertTriangle
            className="text-gv-ember size-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-foreground min-w-0 flex-1 leading-relaxed">
            {error}
          </p>
          {errorCode === "PRECONDITION_FAILED" && onSync && (
            <Button
              variant="outline"
              size="sm"
              onClick={onSync}
              className="h-7 rounded-[var(--gv-radius-md)] text-xs"
            >
              Sync files
            </Button>
          )}
          {canRetryError && onRunAnalysis && (
            <Button
              variant="outline"
              size="sm"
              disabled={!canRun}
              onClick={() => onRunAnalysis(Boolean(isUpToDate))}
              className="h-7 rounded-[var(--gv-radius-md)] text-xs"
            >
              Retry
            </Button>
          )}
        </div>
      )}

      {insufficientCredits && !error && (
        <p className="text-gv-amber mt-3 text-xs">
          Insufficient AI credits. You need {costText} to run risk analysis.
        </p>
      )}

      {noFiles && !error && (
        <p className="text-muted-foreground mt-3 text-xs">
          Sync the repository first — there are no source files to analyze yet.
        </p>
      )}

      {!riskReport && !isRunning && !error && (
        <div className="text-muted-foreground border-border bg-[var(--ws-surface-inset)] mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--gv-radius-md)] border border-dashed px-3.5 py-2.5 text-xs">
          <span>
            Not run yet. Analysis runs only when you ask and costs {costText}.
          </span>
        </div>
      )}

      {riskReport && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {isUpToDate && (
              <span className="text-gv-moss font-medium">
                Cached for current commit
              </span>
            )}
            {isOutdated && (
              <span className="text-gv-amber font-medium">
                Outdated — code changed since last analysis
              </span>
            )}
            {riskReport.commitSha && (
              <code className="text-muted-foreground font-mono text-[11px]">
                {riskReport.commitSha.slice(0, 7)}
              </code>
            )}
            {riskReport.generatedAt &&
              !Number.isNaN(new Date(riskReport.generatedAt).getTime()) && (
                <span className="text-muted-foreground tabular-nums">
                  {formatDate(riskReport.generatedAt)}
                </span>
              )}
          </div>

          {riskReport.summary && (
            <p className="text-muted-foreground max-w-[70ch] text-sm leading-relaxed">
              {riskReport.summary}
            </p>
          )}

          {sortedRisks.length === 0 ? (
            <p className="text-muted-foreground border-border border-t pt-3 text-xs">
              No potential risks reported in the analyzed files. AI suggestions
              can miss issues and do not replace a manual review or audit.
            </p>
          ) : (
            <ul
              aria-label="Reported potential risks"
              className="divide-border border-border divide-y border-t"
            >
              {sortedRisks.map((risk, index) => {
                const style =
                  SEVERITY_STYLE[risk.severity] ?? SEVERITY_STYLE.low;
                return (
                  <li
                    key={`${risk.file}:${risk.line ?? 0}:${risk.title}:${index}`}
                    className="space-y-1.5 py-3.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-[var(--gv-radius-sm)] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase",
                          style.badge,
                        )}
                      >
                        {style.label}
                      </span>
                      <h3 className="text-foreground min-w-0 text-sm font-medium">
                        {risk.title}
                      </h3>
                      <span className="ml-auto max-w-full">
                        <CitationLink
                          path={risk.file}
                          line={risk.line}
                          endLine={risk.endLine}
                          onOpenFile={onOpenFile}
                        />
                      </span>
                    </div>
                    <p className="text-muted-foreground max-w-[75ch] text-xs leading-relaxed">
                      {risk.description}
                    </p>
                    {risk.recommendation && (
                      <p className="text-foreground/90 max-w-[75ch] text-xs leading-relaxed">
                        <span className="text-muted-foreground font-medium">
                          Suggestion:{" "}
                        </span>
                        {risk.recommendation}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export { RiskAnalysisSection };
export default memo(RiskAnalysisSection);
