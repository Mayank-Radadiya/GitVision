"use client";

import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import { User, Bot, Copy, Check, FileText, ChevronDown } from "lucide-react";
import { createContext, memo, useContext, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { CodeBlock } from "./code-block";
import { Badge } from "@/src/shared/components/ui/badge";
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
  /** Project the cited files belong to. Absent for general chats. */
  projectId?: string | null;
}

const INITIAL_VISIBLE_CITATIONS = 6;

// Context lets module-hoisted MARKDOWN_COMPONENTS pass the streaming flag into
// CodeBlock without changing component identity (no unmount/remount flicker).
const StreamingMessageContext = createContext(false);

function MarkdownCode({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  const isStreaming = useContext(StreamingMessageContext);
  const match = /language-([\w.+#-]+)/.exec(className || "");
  const hasNewline = typeof children === "string" && children.includes("\n");
  const isInline = !match && !className && !hasNewline;

  if (isInline) {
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
  a({ children, href }) {
    if (!isSafeHref(href)) {
      return <span className="underline">{children}</span>;
    }
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary decoration-primary/40 hover:decoration-primary underline underline-offset-2 transition-colors"
      >
        {children}
      </a>
    );
  },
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

function isSafeHref(href: string | undefined): href is string {
  if (!href) return false;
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

function ThinkingIndicator() {
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="flex items-center gap-1.5">
        <span
          className="bg-primary/70 h-1.5 w-1.5 animate-bounce rounded-full"
          style={{ animationDelay: "0ms", animationDuration: "1.2s" }}
        />
        <span
          className="bg-primary/70 h-1.5 w-1.5 animate-bounce rounded-full"
          style={{ animationDelay: "150ms", animationDuration: "1.2s" }}
        />
        <span
          className="bg-primary/70 h-1.5 w-1.5 animate-bounce rounded-full"
          style={{ animationDelay: "300ms", animationDuration: "1.2s" }}
        />
      </div>
      <span className="text-muted-foreground animate-pulse text-xs">
        Thinking...
      </span>
    </div>
  );
}

/**
 * Citation badge — links into the code viewer when scoped to a project.
 * General chats render inert text because no viewer route exists for them.
 */
function CitationBadge({
  file,
  projectId,
}: {
  file: string;
  projectId?: string | null;
}) {
  const badge = (
    <Badge
      variant="outline"
      className={cn(
        "border-border bg-muted/40 text-muted-foreground gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-normal transition-colors",
        projectId
          ? "hover:border-primary/40 hover:bg-primary/5 hover:text-foreground cursor-pointer"
          : "cursor-default",
      )}
    >
      <FileText className="h-3 w-3 shrink-0" />
      <span className="max-w-[180px] truncate">{file.split("/").pop()}</span>
    </Badge>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {projectId ? (
          <Link
            href={`/code-viewer/${projectId}?file=${encodeURIComponent(file)}`}
            aria-label={`View ${file} in code viewer`}
          >
            {badge}
          </Link>
        ) : (
          badge
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <p className="font-mono text-xs">{file}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export const ChatMessage = memo(function ChatMessage({
  role,
  content,
  relatedFiles,
  isStreaming,
  projectId,
}: ChatMessageProps) {
  const [copied, setCopied] = useState(false);
  const [showAllCitations, setShowAllCitations] = useState(false);
  const isUser = role === "user";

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

  if (!isUser && isStreaming && !content) {
    return (
      <div className="group flex gap-3 px-4 py-5">
        <div className="bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
          <Bot className="h-4 w-4" />
        </div>
        <div className="flex max-w-[88%] flex-col items-start gap-2 sm:max-w-[85%]">
          <span className="text-muted-foreground text-xs font-medium">
            GitVision AI
          </span>
          <div className="border-border bg-card rounded-2xl rounded-tl-sm border px-4 py-3 shadow-xs">
            <ThinkingIndicator />
          </div>
        </div>
      </div>
    );
  }

  const dedupedFiles = relatedFiles ? [...new Set(relatedFiles)] : [];
  const visibleFiles = showAllCitations
    ? dedupedFiles
    : dedupedFiles.slice(0, INITIAL_VISIBLE_CITATIONS);
  const hiddenCount = dedupedFiles.length - visibleFiles.length;

  return (
    <div
      className={cn(
        "group flex gap-3 px-4 py-4 sm:py-5",
        isUser && "flex-row-reverse",
      )}
    >
      {/* Avatar */}
      <div
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
          isUser
            ? "border-border bg-muted text-foreground"
            : "border-primary/20 bg-primary/10 text-primary",
        )}
      >
        {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </div>

      {/* Content */}
      <div
        className={cn(
          "flex min-w-0 max-w-[88%] flex-col gap-1.5 sm:max-w-[85%]",
          isUser ? "items-end" : "items-start flex-1",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 px-1",
            isUser && "flex-row-reverse",
          )}
        >
          <span className="text-muted-foreground text-xs font-medium">
            {isUser ? "You" : "GitVision AI"}
          </span>
          {content && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label={
                copied ? "Message copied to clipboard" : "Copy message content"
              }
              className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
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
            "relative min-w-0 rounded-2xl px-4 py-3 text-sm",
            isUser
              ? "bg-blue-600 text-white rounded-tr-sm shadow-xs dark:bg-blue-600/90"
              : "border-border bg-card text-card-foreground w-full rounded-tl-sm border shadow-xs dark:border-white/[0.07] dark:bg-[#15151a]",
          )}
        >
          {isUser ? (
            <p className="leading-relaxed break-words whitespace-pre-wrap">
              {content}
            </p>
          ) : (
            <StreamingMessageContext.Provider value={Boolean(isStreaming)}>
              <div className="chat-markdown max-w-none min-w-0">
                <ReactMarkdown components={MARKDOWN_COMPONENTS}>
                  {content}
                </ReactMarkdown>
                {isStreaming && (
                  <span
                    aria-hidden="true"
                    className="bg-primary ml-0.5 inline-block h-4 w-0.5 animate-pulse rounded-full align-middle"
                  />
                )}
              </div>
            </StreamingMessageContext.Provider>
          )}
        </div>

        {/* Sources */}
        {dedupedFiles.length > 0 && (
          <TooltipProvider>
            <div className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5">
              <span className="text-muted-foreground text-[11px] font-medium">
                Sources:
              </span>
              {visibleFiles.map((file) => (
                <CitationBadge key={file} file={file} projectId={projectId} />
              ))}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllCitations(true)}
                  className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] transition-colors"
                >
                  <ChevronDown className="h-3 w-3" />+{hiddenCount} more
                </button>
              )}
            </div>
          </TooltipProvider>
        )}
      </div>
    </div>
  );
});
