"use client";

/**
 * Code Viewer — README & repository overview.
 *
 * Shown when no file is explicitly selected so the reader lands on context
 * instead of a blank pane. Uses real repository briefing & README markdown.
 */

import { memo } from "react";
import ReactMarkdown from "react-markdown";
import { BookOpen, FileCode2, GitBranch } from "lucide-react";
import type { RepoBriefing } from "@/db/schema";
import { formatCount } from "@/shared/lib/format";

interface ReadmeOverviewProps {
  projectName: string;
  briefing: RepoBriefing | null;
  readmeContent: string | null;
  readmePath: string | null;
  fileCount: number;
  totalBranches: number;
  suggestions: string[];
  onPickFile: (path: string) => void;
}

function ReadmeOverview({
  projectName,
  briefing,
  readmeContent,
  readmePath,
  fileCount,
  totalBranches,
  suggestions,
  onPickFile,
}: ReadmeOverviewProps) {
  return (
    <div className="bg-background min-h-0 flex-1 overflow-y-auto px-6 py-6">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Repo overview */}
        <section className="border-border bg-card rounded-lg border p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-foreground text-base font-semibold">
              {projectName}
            </h2>
            <div className="text-muted-foreground flex items-center gap-3 font-mono text-[11px] tabular-nums">
              <span>{formatCount(fileCount)} stored</span>
              <span className="inline-flex items-center gap-1">
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                {formatCount(totalBranches)}
              </span>
            </div>
          </div>

          {briefing?.summary ? (
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {briefing.summary}
            </p>
          ) : (
            <p className="text-muted-foreground mt-2 text-sm">
              Select a file from the explorer or press{" "}
              <kbd className="border-border bg-muted rounded border px-1 font-mono text-[11px]">
                ⌘P
              </kbd>{" "}
              to jump anywhere in this repository.
            </p>
          )}

          {briefing?.techStack && briefing.techStack.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {briefing.techStack.slice(0, 10).map((tech) => (
                <span
                  key={tech}
                  className="border-border bg-muted/50 text-foreground rounded border px-2 py-0.5 font-mono text-[11px]"
                >
                  {tech}
                </span>
              ))}
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="border-border mt-4 border-t pt-3">
              <p className="text-muted-foreground mb-2 text-[11px] font-medium">
                Key files to start reading
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((path) => (
                  <button
                    key={path}
                    type="button"
                    onClick={() => onPickFile(path)}
                    className="border-border hover:bg-accent inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs transition-colors"
                  >
                    <FileCode2
                      className="text-muted-foreground h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    {path.replace(/^\//, "")}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* README */}
        {readmeContent && (
          <section className="border-border bg-card overflow-hidden rounded-lg border">
            <div className="border-border flex items-center justify-between border-b px-4 py-2">
              <span className="text-foreground inline-flex items-center gap-1.5 font-mono text-xs font-medium">
                <BookOpen
                  className="text-muted-foreground h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {readmePath?.replace(/^\//, "") || "README.md"}
              </span>
              {readmePath && (
                <button
                  type="button"
                  onClick={() => onPickFile(readmePath)}
                  className="text-muted-foreground hover:text-foreground cursor-pointer text-[11px] transition-colors duration-150"
                >
                  View source
                </button>
              )}
            </div>
            <div className="text-foreground max-w-none space-y-3 px-6 py-5 text-sm leading-relaxed [overflow-wrap:anywhere] [&_a]:text-foreground [&_a]:underline [&_a]:decoration-border [&_a]:underline-offset-4 [&_a:hover]:decoration-foreground [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-foreground/[0.07] [&_code]:px-1 [&_code]:py-[1px] [&_code]:font-mono [&_code]:text-[12px] [&_h1]:border-b [&_h1]:border-border [&_h1]:pb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mt-6 [&_h2]:border-b [&_h2]:border-border/60 [&_h2]:pb-1.5 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:text-sm [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:text-muted-foreground [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-border [&_pre]:bg-background [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground">
              <ReactMarkdown>{readmeContent}</ReactMarkdown>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default memo(ReadmeOverview);
