"use client";
import { useState } from "react";
import toast from "react-hot-toast";
import { trpc } from "@/src/lib/trpc/client";
import type { RepoRiskReport } from "@/db/schema";
import type { WorkspaceProject } from "../workspace-types";
import type { OverviewDashboardProps } from "./index";
import { RepoBriefingSection } from "./repo-briefing";
import { RiskAnalysisSection } from "./risk-analysis-section";
function pickFresherRiskReport(
  local: { report: RepoRiskReport; commitSha: string | null } | null,
  remote: RepoRiskReport | null | undefined,
  remoteCommitSha: string | null | undefined,
): {
  report: RepoRiskReport | null | undefined;
  commitSha: string | null | undefined;
} {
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

export default function Reports({
  project,
  creditsRemaining,
  onOpenFile,
  onSync,
  onRetryDetails,
}: Pick<
  OverviewDashboardProps,
  "creditsRemaining" | "onOpenFile" | "onSync" | "onRetryDetails"
> & { project: WorkspaceProject }) {
  const {
    id: projectId,
    lastSyncedCommitSha,
    riskReport,
    riskReportCommitSha,
  } = project;
  const utils = trpc.useUtils();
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

  return (
    <div className="overview-reports">
      {(!lastSyncedCommitSha ||
        (project.briefing && !project.briefingCommitSha) ||
        (chosenRisk.report && !chosenRisk.commitSha)) && (
        <p className="text-muted-foreground text-xs">
          The report revision could not be verified against the synced files.
        </p>
      )}
      <RepoBriefingSection
        briefing={project.briefing}
        embeddingStatus={project.embeddingStatus}
        briefingCommitSha={project.briefingCommitSha}
        lastSyncedCommitSha={lastSyncedCommitSha}
        onRetry={onRetryDetails}
        onOpenFile={onOpenFile}
      />
      <RiskAnalysisSection
        riskReport={chosenRisk.report}
        riskReportCommitSha={chosenRisk.commitSha}
        lastSyncedCommitSha={lastSyncedCommitSha}
        creditsRemaining={creditsRemaining}
        totalFiles={project.totalFiles}
        isRunning={isAnalyzingForProject}
        error={scopedRiskError?.message}
        errorCode={scopedRiskError?.code}
        onRunAnalysis={(force) => {
          setRiskError(null);
          analyzeRisks.mutate({ projectId, force });
        }}
        onSync={onSync}
        onOpenFile={onOpenFile}
      />
    </div>
  );
}
