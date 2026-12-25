"use client";

import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import { Copy, Check, FileText, ChevronDown } from "lucide-react";
import { createContext, memo, useContext, useMemo, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { ChatMark } from "./chat-identity";
import { CodeBlock } from "./code-block";
import { Badge } from "@/src/shared/components/ui/badge";
import {
  resolveSourceCitation,
  safeSourcePaths,
  sourceCitationHref,
} from "../lib/citations";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/src/shared/components/ui/tooltip";

interface ChatMessageProps {
  role: "user" | "assistant" | "system";
  content: string;
  relatedFiles?: string[];
  isStreaming?: boolean;
  pendingLabel?: string;
  /** Project the cited files belong to. Absent for general chats. */
  projectId?: string | null;
}

const INITIAL_VISIBLE_CITATIONS = 6;

// Context lets module-hoisted MARKDOWN_COMPONENTS pass the streaming flag into
// CodeBlock without changing component identity (no unmount/remount flicker).
const StreamingMessageContext = createContext(false);
const CitationContext = createContext<{
  projectId?: string | null;
  files: string[];
}>({ files: [] });
const InsideMarkdownLinkContext = createContext(false);

function MarkdownCode({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  const isStreaming = useContext(StreamingMessageContext);
  const { projectId, files } = useContext(CitationContext);
  const insideLink = useContext(InsideMarkdownLinkContext);
  const match = /language-([\w.+#-]+)/.exec(className || "");
  const hasNewline = typeof children === "string" && children.includes("\n");
  const isInline = !match && !className && !hasNewline;

  if (isInline) {
    const citation =
      !insideLink && projectId && typeof children === "string"
        ? resolveSourceCitation(children, files)
        : null;
    if (citation && projectId) {
      return (
        <Link
          href={sourceCitationHref(projectId, citation)}
          className="text-primary focus-visible:ring-ring rounded font-mono text-[12.5px] underline underline-offset-2 focus-visible:ring-2"
          aria-label={`View ${children} in code viewer`}
        >
          {children}
        </Link>
      );
    }
    return (
      <code
        className="border-border bg-muted text-foreground rounded-md border px-1.5 py-0.5 font-mono text-[12.5px] dark:border-white/[0.08] dark:bg-[#1e1e24]"
        {...props}
      >
        {children}
      </code>
    );
  }

  return (
    <CodeBlock
      language={match?.[1]}
      className={className}
      isStreaming={isStreaming}
    >
      {children}
    </CodeBlock>
  );
}

// Hoisted to module scope so re-renders during streaming (or typing in the
// composer) keep component identities stable and never unmount/remount CodeBlock
// — preserving Shiki tokens, wrap toggle, and post-click "Copied" feedback.
const MARKDOWN_COMPONENTS: Components = {
  code: MarkdownCode,
  pre({ children }) {
    return <>{children}</>;
  },
  p({ children }) {
    return (
      <p className="text-foreground/90 mb-3 leading-[1.7] last:mb-0">
        {children}
      </p>
    );
  },
  ul({ children }) {
    return (
      <ul className="text-foreground/90 marker:text-primary/70 mb-3 list-disc space-y-1.5 pl-5">
        {children}
      </ul>
    );
  },
  ol({ children }) {
    return (
      <ol className="text-foreground/90 marker:text-primary/70 mb-3 list-decimal space-y-1.5 pl-5">
        {children}
      </ol>
    );
  },
  li({ children }) {
    return <li className="leading-[1.65]">{children}</li>;
  },
  h1({ children }) {
    return (
      <h1 className="text-foreground border-border mt-5 mb-3 border-b pb-2 text-lg font-semibold first:mt-0">
        {children}
      </h1>
    );
  },
  h2({ children }) {
    return (
      <h2 className="text-foreground mt-4 mb-2 text-base font-semibold first:mt-0">
        {children}
      </h2>
    );
  },
  h3({ children }) {
    return (
      <h3 className="text-foreground mt-3 mb-1.5 text-sm font-semibold first:mt-0">
        {children}
      </h3>
    );
  },
  blockquote({ children }) {
    return (
      <blockquote className="border-primary/40 text-muted-foreground bg-muted/30 my-3 rounded-r-md border-l-2 py-1.5 pr-3 pl-4 italic">
        {children}
      </blockquote>
    );
  },
  strong({ children }) {
    return (
      <strong className="text-foreground font-semibold">{children}</strong>
    );
  },
  a: MarkdownLink,
  hr() {
    return <hr className="border-border my-4" />;
  },
  table({ children }) {
    return (
      <div className="border-border my-3 overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">{children}</table>
      </div>
    );
  },
  th({ children }) {
    return (
      <th className="border-border bg-muted/50 text-foreground border-b px-3 py-2 text-left text-xs font-semibold">
        {children}
      </th>
    );
  },
  td({ children }) {
    return (
      <td className="border-border/60 text-foreground/85 border-b px-3 py-2">
        {children}
      </td>
    );
  },
};

function MarkdownLink({ children, href }: React.ComponentProps<"a">) {
  const { projectId, files } = useContext(CitationContext);
  const citation =
    href && projectId ? resolveSourceCitation(href, files) : null;
  if (citation && projectId)
    return (
      <InsideMarkdownLinkContext.Provider value={true}>
        <Link
          href={sourceCitationHref(projectId, citation)}
          className="text-primary focus-visible:ring-ring rounded underline underline-offset-2 focus-visible:ring-2"
        >
          {children}
        </Link>
      </InsideMarkdownLinkContext.Provider>
    );
  if (!isSafeHref(href)) return <span className="underline">{children}</span>;
  return (
    <InsideMarkdownLinkContext.Provider value={true}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary decoration-primary/40 hover:decoration-primary underline underline-offset-2 transition-colors"
      >
        {children}
      </a>
    </InsideMarkdownLinkContext.Provider>
  );
}

function isSafeHref(href: string | undefined): href is string {
  if (!href || !/^(https?:\/\/|mailto:)/i.test(href)) return false;
  try {
    const parsed = new URL(href, "https://example.com");
    return (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

// Show the path for ambiguous basenames, including collisions with sources
// behind "Show more". Keep the original path for the code viewer.
function labelSources(files: string[] = []) {
  const paths = [...safeSourcePaths(files)];
  const names = new Map<string, number>();
  const sources = paths.map((file) => {
    const name = file.slice(file.lastIndexOf("/") + 1);
    names.set(name, (names.get(name) ?? 0) + 1);
    return { file, name };
  });
  return sources.map(({ file, name }) => ({
    file,
    label: names.get(name) === 1 ? name : file.replace(/^\/+/, ""),
  }));
}

/**
 * Citation badge — links into the code viewer when scoped to a project.
 * General chats render inert text because no viewer route exists for them.
 */
function CitationBadge({
  file,
  label,
  projectId,
}: {
  file: string;
  label: string;
  projectId?: string | null;
}) {
  const badge = (
    <Badge
      variant="outline"
      className={cn(
        "border-border bg-muted/40 text-foreground/80 max-w-full gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
        projectId
          ? "hover:text-foreground cursor-pointer hover:border-indigo-400/50 hover:bg-indigo-500/5"
          : "cursor-default",
      )}
    >
      <FileText className="h-3 w-3 shrink-0" />
      <span className="max-w-64 truncate">{label}</span>
    </Badge>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {projectId ? (
          <Link
            href={sourceCitationHref(projectId, { file })}
            className="inline-flex max-w-full min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label={`View ${file} in code viewer`}
          >
            {badge}
          </Link>
        ) : (
          badge
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <p className="max-w-[80vw] font-mono text-xs break-all">{file}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export const ChatMessage = memo(function ChatMessage({
  role,
  content,
  relatedFiles,
  isStreaming,
  pendingLabel,
  projectId,
}: ChatMessageProps) {
  const [copied, setCopied] = useState(false);
  const [showAllCitations, setShowAllCitations] = useState(false);
  const isUser = role === "user";
  const sources = useMemo(() => labelSources(relatedFiles), [relatedFiles]);
  const citationContext = useMemo(
    () => ({ projectId, files: sources.map((source) => source.file) }),
    [projectId, sources],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  if (!isUser && !isStreaming && !content) {
    return null;
  }

  const visibleFiles = showAllCitations
    ? sources
    : sources.slice(0, INITIAL_VISIBLE_CITATIONS);
  const hiddenCount = sources.length - visibleFiles.length;

  return (
    <div
      className={cn(
        "group flex gap-3 px-4 py-5 sm:py-6",
        isUser && "flex-row-reverse",
      )}
    >
      {/* Content */}
      <div
        className={cn(
          "flex min-w-0 flex-col gap-2",
          isUser ? "max-w-[90%] items-end" : "w-full items-start",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 px-1",
            isUser && "flex-row-reverse",
          )}
        >
          <span className="text-muted-foreground text-xs font-medium">
            {isUser ? (
              "You"
            ) : (
              <span className="font-gv-display text-foreground inline-flex items-center gap-2 text-base font-semibold tracking-tight">
                <ChatMark className="w-7" />
                GitVision AI
              </span>
            )}
          </span>
          {content && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label={
                copied ? "Message copied to clipboard" : "Copy message content"
              }
              className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] opacity-100 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-fine:opacity-0"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Copied
                  </span>
                </>
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          )}
        </div>

        <div
          className={cn(
            "relative max-w-full min-w-0 text-[15px] leading-7 [overflow-wrap:anywhere]",
            isUser
              ? "rounded-[20px] rounded-tr-md bg-[#e9ebff] px-5 py-3 text-indigo-950 dark:bg-[#262644] dark:text-indigo-50"
              : "text-foreground w-full",
          )}
        >
          {!content && isStreaming ? (
            <span
              role="status"
              className="text-muted-foreground inline-flex items-center gap-2 text-sm"
            >
              <span
                aria-hidden
                className="size-2 rounded-full bg-indigo-500 motion-safe:animate-pulse"
              />
              {pendingLabel ?? "Preparing the answer…"}
            </span>
          ) : isUser ? (
            <p className="leading-relaxed break-words whitespace-pre-wrap">
              {content}
            </p>
          ) : (
            <StreamingMessageContext.Provider value={Boolean(isStreaming)}>
              <CitationContext.Provider value={citationContext}>
                <div className="chat-markdown max-w-none min-w-0">
                  <ReactMarkdown components={MARKDOWN_COMPONENTS}>
                    {content}
                  </ReactMarkdown>
                  {isStreaming && (
                    <span
                      aria-hidden="true"
                      className="ml-0.5 inline-block h-4 w-0.5 rounded-full bg-indigo-500 align-middle motion-safe:animate-pulse"
                    />
                  )}
                </div>
              </CitationContext.Provider>
            </StreamingMessageContext.Provider>
          )}
        </div>

        {/* Sources */}
        {sources.length > 0 && (
          <TooltipProvider>
            <div className="border-border/70 mt-2 flex w-full flex-wrap items-center gap-2 border-t pt-3">
              <span className="text-muted-foreground mr-1 text-xs font-medium">
                Sources
              </span>
              {visibleFiles.map(({ file, label }) => (
                <CitationBadge
                  key={file}
                  file={file}
                  label={label}
                  projectId={projectId}
                />
              ))}
              {sources.length > INITIAL_VISIBLE_CITATIONS && (
                <button
                  type="button"
                  aria-expanded={showAllCitations}
                  onClick={() => setShowAllCitations(!showAllCitations)}
                  className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] transition-colors"
                >
                  <ChevronDown
                    className={cn("h-3 w-3", showAllCitations && "rotate-180")}
                  />
                  {showAllCitations ? "Show fewer" : `+${hiddenCount} more`}
                </button>
              )}
            </div>
          </TooltipProvider>
        )}
      </div>
    </div>
  );
});
