"use client";

import { memo } from "react";
import { BookOpen, ChevronDown, Clock } from "lucide-react";
import type { RepoBriefing } from "@/db/schema";

import { cn } from "@/shared/lib/utils";

interface RepoBriefingSectionProps {
  briefing: RepoBriefing | null | undefined;
  embeddingStatus: string | null | undefined;
  /** Suppress the one-paragraph summary when it is already surfaced above the fold. */
  hideSummary?: boolean;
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

function RepoBriefingSection({
  briefing,
  embeddingStatus,
  hideSummary = false,
  className,
}: RepoBriefingSectionProps) {
  const missing = describeMissing(embeddingStatus);
  return (
    <section
      aria-label="Repository briefing"
      className={cn(
        "border-border bg-card min-w-0 rounded-xl border px-5 py-5 sm:px-6",
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <BookOpen className="text-muted-foreground size-4" aria-hidden="true" />
        <h2 className="text-base font-semibold tracking-tight">
          Repository briefing
        </h2>
        {briefing && (
          <span className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground ml-auto rounded-md border px-2 py-0.5 font-mono text-[10px]">
            AI generated
          </span>
        )}
      </div>
      {!briefing ? (
        <div className="bg-[var(--ws-surface-inset)]/45 border-border rounded-lg border border-dashed px-4 py-3.5">
          <p className="text-foreground flex items-center gap-1.5 text-xs font-medium">
            {(embeddingStatus === "pending" ||
              embeddingStatus === "processing") && (
              <Clock className="size-3" aria-hidden="true" />
            )}
            {missing.title}
          </p>
          <p className="text-muted-foreground mt-1 text-[11px] leading-relaxed">
            {missing.body}
          </p>
        </div>
      ) : (
        <>
          {!hideSummary && (
            <p className="text-muted-foreground max-w-4xl text-sm leading-7">
              {briefing.summary}
            </p>
          )}
          {briefing.techStack.length > 0 && (
            <ul
              aria-label="Technology stack"
              className={cn(
                "flex flex-wrap gap-1.5",
                !hideSummary && "mt-4",
              )}
            >
              {briefing.techStack.map((tech) => (
                <li
                  key={tech}
                  className="border-border bg-[var(--ws-surface-inset)] rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium"
                >
                  {tech}
                </li>
              ))}
            </ul>
          )}
          {(briefing.description ||
            briefing.architecture ||
            briefing.keyComponents.length > 0) && (
            <details
              className={cn(
                "group border-border",
                (!hideSummary || briefing.techStack.length > 0) &&
                  "mt-4 border-t pt-3",
              )}
            >
              <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-2 py-1 text-xs font-medium transition-colors [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  className="size-3.5 transition-transform duration-200 group-open:rotate-180"
                  aria-hidden="true"
                />
                Explore architecture and key components
              </summary>
              <div className="overview-details-body mt-4 grid gap-6 lg:grid-cols-2">
                <div className="space-y-5">
                  {briefing.description && (
                    <div>
                      <h3 className="mb-2 text-xs font-medium">
                        About this repository
                      </h3>
                      <p className="text-muted-foreground text-xs leading-6">
                        {briefing.description}
                      </p>
                    </div>
                  )}
                  {briefing.architecture && (
                    <div>
                      <h3 className="mb-2 text-xs font-medium">Architecture</h3>
                      <p className="text-muted-foreground text-xs leading-6">
                        {briefing.architecture}
                      </p>
                    </div>
                  )}
                </div>
                {briefing.keyComponents.length > 0 && (
                  <div>
                    <h3 className="mb-3 text-xs font-medium">Key components</h3>
                    <ul className="space-y-4">
                      {briefing.keyComponents.map((component) => (
                        <li key={component.name}>
                          <p className="text-xs font-medium">
                            {component.name}
                          </p>
                          <p className="text-muted-foreground mt-1 text-xs leading-5">
                            {component.role}
                          </p>
                          {component.paths?.length > 0 && (
                            <ul className="mt-2 flex flex-wrap gap-1.5">
                              {component.paths.map((path) => (
                                <li
                                  key={path}
                                  className="text-muted-foreground bg-muted/30 max-w-full rounded px-1.5 py-0.5 font-mono text-xs break-all"
                                >
                                  {path}
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

export default memo(RepoBriefingSection);
export { RepoBriefingSection, describeMissing };
