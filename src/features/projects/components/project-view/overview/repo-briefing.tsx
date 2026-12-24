"use client";

import { memo } from "react";
import { AlertCircle, BookOpen, Clock } from "lucide-react";
import type { RepoBriefing, RepoBriefingCitation } from "@/db/schema";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import { CitationLink } from "./citation-link";

interface RepoBriefingSectionProps {
  briefing: RepoBriefing | null | undefined;
  embeddingStatus: string | null | undefined;
  briefingCommitSha?: string | null;
  lastSyncedCommitSha?: string | null;
  isLoading?: boolean;
  hasFailed?: boolean;
  onRetry?: () => void;
  onOpenFile?: (
    path: string,
    line?: number | null,
    endLine?: number | null,
  ) => void;
  className?: string;
}

function describeMissing(status: string | null | undefined): {
  title: string;
  body: string;
} {
  if (status === "pending" || status === "processing")
    return {
      title: "Repository briefing is being prepared",
      body: "Your summary and architecture notes will appear after indexing finishes.",
    };
  if (status === "failed")
    return {
      title: "Repository briefing unavailable",
      body: "Indexing did not complete. You can still explore the synced code and project activity.",
    };
  return {
    title: "No repository briefing yet",
    body: "A summary has not been generated for this repository.",
  };
}

function citationKey(citation: RepoBriefingCitation): string {
  return `${citation.path}:${citation.line ?? ""}:${citation.endLine ?? ""}`;
}

function RepoBriefingSection({
  briefing,
  embeddingStatus,
  briefingCommitSha,
  lastSyncedCommitSha,
  isLoading = false,
  hasFailed = false,
  onRetry,
  onOpenFile,
  className,
}: RepoBriefingSectionProps) {
  const missing = describeMissing(embeddingStatus);

  if (isLoading) {
    return (
      <section
        aria-label="Loading repository briefing"
        className={cn("project-overview-panel min-w-0 space-y-3", className)}
      >
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Skeleton className="h-5 w-16 rounded-[var(--gv-radius-sm)]" />
          <Skeleton className="h-5 w-20 rounded-[var(--gv-radius-sm)]" />
          <Skeleton className="h-5 w-14 rounded-[var(--gv-radius-sm)]" />
        </div>
      </section>
    );
  }

  if (hasFailed) {
    return (
      <section
        aria-labelledby="repo-briefing-heading"
        className={cn("project-overview-panel min-w-0", className)}
      >
        <div className="mb-3 flex items-center gap-2.5">
          <span className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center" aria-hidden="true">
            <BookOpen className="size-4" />
          </span>
          <h2
            id="repo-briefing-heading"
            className="text-base font-semibold tracking-tight"
          >
            Repository brief
          </h2>
        </div>
        <div
          role="alert"
          className="border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] flex flex-wrap items-center gap-3 rounded-[var(--gv-radius-md)] border px-3.5 py-2.5 text-xs"
        >
          <AlertCircle
            className="text-gv-ember size-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-foreground min-w-0 flex-1">
            Repository brief couldn’t be loaded.
          </p>
          {onRetry && (
            <Button
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="h-7 rounded-[var(--gv-radius-md)] text-xs"
            >
              Retry
            </Button>
          )}
        </div>
      </section>
    );
  }

  const summaryText = briefing?.summary?.trim() || "";
  const purposeText = briefing?.purpose?.trim() || summaryText;
  const showSummarySeparately = Boolean(
    briefing?.purpose?.trim() &&
      summaryText &&
      summaryText !== briefing.purpose.trim(),
  );
  const showDescription = Boolean(
    briefing?.description?.trim() &&
      briefing.description.trim() !== purposeText &&
      briefing.description.trim() !== summaryText,
  );

  const techStack = briefing?.techStack ?? [];
  const keyComponents = briefing?.keyComponents ?? [];
  const entryPoints = briefing?.entryPoints ?? [];
  const entryKeys = new Set(entryPoints.map(citationKey));
  const keyFiles = (briefing?.citations ?? []).filter(
    (citation) => !entryKeys.has(citationKey(citation)),
  );
  const hasBriefContent = Boolean(
    purposeText ||
      showSummarySeparately ||
      showDescription ||
      techStack.length > 0 ||
      keyComponents.length > 0 ||
      entryPoints.length > 0 ||
      briefing?.architecture?.trim() ||
      keyFiles.length > 0,
  );
  const briefOutdated = Boolean(
    hasBriefContent &&
      briefingCommitSha &&
      lastSyncedCommitSha &&
      briefingCommitSha !== lastSyncedCommitSha,
  );

  return (
    <section
      aria-labelledby="repo-briefing-heading"
      className={cn("project-overview-panel min-w-0", className)}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="project-overview-panel-icon inline-flex shrink-0 items-center justify-center" aria-hidden="true">
          <BookOpen className="size-4" />
        </span>
        <h2
          id="repo-briefing-heading"
          className="text-base font-semibold tracking-tight"
        >
          Repository brief
        </h2>
        {briefOutdated && (
          <span className="text-gv-amber text-[11px] font-medium">
            Outdated commit
          </span>
        )}
        {hasBriefContent && (
          <span className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground ml-auto rounded-[var(--gv-radius-sm)] border px-1.5 py-0.5 font-mono text-[10px] font-medium">
            AI generated
          </span>
        )}
      </div>

      {!hasBriefContent ? (
        <div className="bg-[var(--ws-surface-inset)] border-border rounded-[var(--gv-radius-md)] border border-dashed px-4 py-3">
          <p className="text-foreground flex items-center gap-1.5 text-xs font-medium">
            {(embeddingStatus === "pending" ||
              embeddingStatus === "processing") && (
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            {missing.title}
          </p>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
            {missing.body}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {purposeText && (
            <p className="text-foreground/95 max-w-[72ch] text-sm leading-6">
              {purposeText}
            </p>
          )}
          {showSummarySeparately && (
            <p className="text-muted-foreground max-w-[72ch] text-sm leading-6">
              {summaryText}
            </p>
          )}
          {showDescription && (
            <p className="text-muted-foreground max-w-[72ch] text-xs leading-5">
              {briefing?.description}
            </p>
          )}

          {techStack.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground mr-1 text-[11px] font-medium">
                Stack
              </span>
              <ul
                aria-label="Technology stack"
                className="flex flex-wrap gap-1.5"
              >
                {techStack.map((tech, index) => (
                  <li
                    key={`${tech}:${index}`}
                    className="border-border bg-[var(--ws-surface-inset)] text-foreground rounded-[var(--gv-radius-sm)] border px-2 py-0.5 font-mono text-[11px] font-medium"
                  >
                    {tech}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {keyComponents.length > 0 && (
            <div className="border-border border-t pt-4">
              <h3 className="text-muted-foreground mb-3 text-xs font-medium">
                Main contracts &amp; modules
              </h3>
              <ul className="divide-border divide-y">
                {keyComponents.map((component, index) => {
                  const structured = component.citations ?? [];
                  const fallbackPaths =
                    structured.length === 0 ? (component.paths ?? []) : [];
                  return (
                    <li
                      key={`${component.name}:${index}`}
                      className="space-y-1.5 py-2.5 first:pt-0 last:pb-0"
                    >
                      <p className="text-foreground text-sm font-medium">
                        {component.name}
                      </p>
                      <p className="text-muted-foreground max-w-[72ch] text-xs leading-5">
                        {component.role}
                      </p>
                      {(structured.length > 0 || fallbackPaths.length > 0) && (
                        <ul className="flex flex-wrap gap-1.5 pt-0.5">
                          {structured.map((citation, cIndex) => (
                            <li key={`${citationKey(citation)}:${cIndex}`}>
                              <CitationLink
                                path={citation.path}
                                line={citation.line}
                                endLine={citation.endLine}
                                onOpenFile={onOpenFile}
                              />
                            </li>
                          ))}
                          {fallbackPaths.map((path, pIndex) => (
                            <li key={`${path}:${pIndex}`}>
                              <CitationLink
                                path={path}
                                onOpenFile={onOpenFile}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {entryPoints.length > 0 && (
            <div className="border-border border-t pt-4">
              <h3 className="text-muted-foreground mb-2.5 text-xs font-medium">
                Entry points
              </h3>
              <ul className="space-y-2">
                {entryPoints.map((entry, index) => (
                  <li
                    key={`${citationKey(entry)}:${index}`}
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs"
                  >
                    <CitationLink
                      path={entry.path}
                      line={entry.line}
                      endLine={entry.endLine}
                      onOpenFile={onOpenFile}
                    />
                    {(entry.label || entry.note) && (
                      <span className="text-muted-foreground min-w-0">
                        {entry.label && (
                          <span className="text-foreground font-medium">
                            {entry.label}
                          </span>
                        )}
                        {entry.label && entry.note ? " — " : ""}
                        {entry.note}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {briefing?.architecture?.trim() && (
            <div className="border-border border-t pt-4">
              <h3 className="text-muted-foreground mb-1.5 text-xs font-medium">
                Architecture
              </h3>
              <p className="text-muted-foreground max-w-[72ch] text-xs leading-6">
                {briefing.architecture}
              </p>
            </div>
          )}

          {keyFiles.length > 0 && (
            <div className="border-border border-t pt-4">
              <h3 className="text-muted-foreground mb-2 text-xs font-medium">
                Key files
              </h3>
              <ul className="flex flex-wrap gap-1.5">
                {keyFiles.map((citation, index) => (
                  <li key={`${citationKey(citation)}:${index}`}>
                    <CitationLink
                      path={citation.path}
                      line={citation.line}
                      endLine={citation.endLine}
                      onOpenFile={onOpenFile}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default memo(RepoBriefingSection);
export { RepoBriefingSection, describeMissing };
