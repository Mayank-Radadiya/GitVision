"use client";

/**
 * Code Viewer — README & repository overview.
 *
 * Shown when no file is explicitly selected so the reader lands on context
 * instead of a blank pane. Uses real repository briefing & README markdown.
 */

import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { BookOpen, FileCode2, GitBranch } from "lucide-react";
import type { RepoBriefing } from "@/db/schema";
import { formatCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { safeMarkdownHref } from "@/shared/lib/url";

const README_MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children, ...props }) => {
    const safeHref = safeMarkdownHref(href);
    if (!safeHref) return <span>{children}</span>;
    const isExternal = /^https?:\/\//i.test(safeHref);
    return (
      <a
        href={safeHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className="text-[var(--gv-wire)] underline decoration-[var(--gv-wire)]/40 underline-offset-4 transition-colors hover:decoration-[var(--gv-wire)]"
        {...props}
      >
        {children}
      </a>
    );
  },
  h1: ({ children, ...props }) => (
    <h3
      className="border-border text-foreground border-b pb-2 text-xl font-semibold tracking-tight"
      {...props}
    >
      {children}
    </h3>
  ),
  h2: ({ children, ...props }) => (
    <h4
      className="border-border/60 text-foreground mt-6 border-b pb-1.5 text-base font-semibold"
      {...props}
    >
      {children}
    </h4>
  ),
  h3: ({ children, ...props }) => (
    <h5 className="text-foreground mt-4 text-sm font-semibold" {...props}>
      {children}
    </h5>
  ),
  p: ({ children, ...props }) => (
    <p className="text-muted-foreground leading-relaxed" {...props}>
      {children}
    </p>
  ),
  blockquote: ({ children, ...props }) => (
    <blockquote
      className="border-[var(--cv-accent-border)] text-muted-foreground border-l-2 pl-4 italic"
      {...props}
    >
      {children}
    </blockquote>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className?.includes("language-"));
    if (isBlock) {
      return (
        <code className={cn("font-mono text-[12px]", className)} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-[12px]"
        {...props}
      >
        {children}
      </code>
    );
  },
  pre: ({ children, ...props }) => (
    <pre
      className="border-border bg-background overflow-x-auto rounded-lg border p-3.5 text-[12px] leading-relaxed"
      {...props}
    >
      {children}
    </pre>
  ),
};

interface ReadmeOverviewProps {
  projectName: string;
  briefing: RepoBriefing | null;
  readmeContent: string | null;
  readmePath: string | null;
  fileCount: number;
  totalBranches: number | null;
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
              {typeof totalBranches === "number" && Number.isFinite(totalBranches) && (
                <span className="inline-flex items-center gap-1">
                  <GitBranch className="h-3 w-3" aria-hidden="true" />
                  {formatCount(totalBranches)}{" "}
                  {totalBranches === 1 ? "branch" : "branches"}
                </span>
              )}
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
            <div className="text-foreground max-w-none space-y-3 px-6 py-5 text-sm leading-relaxed [overflow-wrap:anywhere] [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground">
              <ReactMarkdown components={README_MARKDOWN_COMPONENTS}>
                {readmeContent}
              </ReactMarkdown>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default memo(ReadmeOverview);
