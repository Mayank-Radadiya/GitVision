"use client";

/**
 * Code Viewer — Right panel with shadcn/ui Tabs:
 * - "Ask": explain the current file or selected line range, streaming from
 *   /api/chat with clickable citations (`path:line`) and credit cost shown.
 * - "Outline": functions, classes, interfaces, types, and exported constants
 *   extracted from the active file.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import ReactMarkdown, { type Components } from "react-markdown";
import {
  AlertTriangle,
  Box,
  Braces,
  Code2,
  CornerDownLeft,
  FileCode2,
  ListTree,
  Loader2,
  MessageSquare,
  Square,
  Type,
  X,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import { cn } from "@/shared/lib/utils";
import { trpc } from "@/src/lib/trpc/client";
import { CHAT_TURN_COST } from "@/src/lib/credits-constants";
import { extractOutline, type SymbolKind } from "./outline";
import type { LineRange } from "./code-surface";

export type RightPanelTab = "ask" | "outline";

interface AskOutlinePanelProps {
  projectId: string;
  activeFilePath: string | null;
  activeFileContent: string;
  activeFileLanguage: string;
  selectedRange: LineRange | null;
  onClearRange: () => void;
  availablePaths: ReadonlySet<string>;
  askDisabledReason: string | null;
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  onJumpToCitation: (path: string, line?: number) => void;
  onJumpToLine: (line: number) => void;
  onClose: () => void;
  /** False while panel is collapsed so idle queries/parsing stay paused. */
  isOpen?: boolean;
  /** Increment + prompt to programmatically submit a question from line selection. */
  pendingQuestion: { id: number; text: string } | null;
  onPendingQuestionHandled: () => void;
}

const ASK_MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children, ...props }) => {
    const isExternal = typeof href === "string" && /^https?:\/\//i.test(href);
    return (
      <a
        href={href}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className="text-[var(--gv-wire)] underline decoration-[var(--gv-wire)]/40 underline-offset-2 transition-colors hover:decoration-[var(--gv-wire)]"
        {...props}
      >
        {children}
      </a>
    );
  },
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className?.includes("language-"));
    if (isBlock) {
      return (
        <code className={cn("font-mono text-[11px]", className)} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="bg-muted text-foreground rounded px-1 py-0.5 font-mono text-[11px]"
        {...props}
      >
        {children}
      </code>
    );
  },
  pre: ({ children, ...props }) => (
    <pre
      className="border-border bg-card overflow-x-auto rounded-md border p-2.5 text-[11px] leading-relaxed"
      {...props}
    >
      {children}
    </pre>
  ),
};

const CITATION_REGEX =
  /([A-Za-z0-9_.\-/]+\.[A-Za-z0-9]{1,8}):(\d+)(?:-(\d+))?/g;

interface ParsedCitation {
  raw: string;
  path: string;
  line: number;
}

function normalizeCandidate(raw: string): string {
  const cleaned = raw.replace(/^\.\//, "");
  return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
}

function extractCitations(
  text: string,
  availablePaths: ReadonlySet<string>,
): ParsedCitation[] {
  const found: ParsedCitation[] = [];
  const seen = new Set<string>();
  CITATION_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = CITATION_REGEX.exec(text)) !== null) {
    const rawPath = match[1];
    const line = Number(match[2]);
    if (!rawPath || !Number.isFinite(line) || line < 1) continue;
    const normalized = normalizeCandidate(rawPath);
    if (!availablePaths.has(normalized)) continue;
    const key = `${normalized}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ raw: match[0], path: normalized, line });
    if (found.length >= 8) break;
  }

  return found;
}

function getMessageText(message: {
  parts?: ReadonlyArray<{ type: string; text?: string }>;
}): string {
  if (!message.parts) return "";
  return message.parts
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("");
}

function symbolIcon(kind: SymbolKind) {
  const cls = "h-3.5 w-3.5 shrink-0";
  switch (kind) {
    case "class":
      return <Box className={cn(cls, "text-[var(--cv-cited)]")} aria-hidden="true" />;
    case "interface":
    case "type":
      return <Type className={cn(cls, "text-foreground/80")} aria-hidden="true" />;
    case "enum":
      return <Braces className={cn(cls, "text-muted-foreground")} aria-hidden="true" />;
    default:
      return <Code2 className={cn(cls, "text-muted-foreground")} aria-hidden="true" />;
  }
}

function AskOutlinePanel({
  projectId,
  activeFilePath,
  activeFileContent,
  activeFileLanguage,
  selectedRange,
  onClearRange,
  availablePaths,
  askDisabledReason,
  activeTab,
  onTabChange,
  onJumpToCitation,
  onJumpToLine,
  onClose,
  isOpen = true,
  pendingQuestion,
  onPendingQuestionHandled,
}: AskOutlinePanelProps) {
  const [input, setInput] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Refs keep the transport stable while always sending current file/range.
  const filePathRef = useRef<string | null>(activeFilePath);
  const rangeRef = useRef<LineRange | null>(selectedRange);
  filePathRef.current = activeFilePath;
  rangeRef.current = selectedRange;

  const creditsQuery = trpc.project.getCredits.useQuery(undefined, {
    staleTime: 60 * 1000,
    enabled: activeTab === "ask" && isOpen,
  });
  const creditsRemaining = creditsQuery.data ?? null;
  const outOfCredits =
    creditsRemaining !== null && creditsRemaining < CHAT_TURN_COST;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: {
          projectId,
          mode: "project",
        },
        prepareSendMessagesRequest: ({
          messages: reqMessages,
          body,
          headers,
          credentials,
          trigger,
          messageId,
        }) => ({
          api: "/api/chat",
          headers,
          credentials,
          body: {
            ...body,
            messages: reqMessages.slice(-16),
            trigger,
            messageId,
            filePath: filePathRef.current ?? undefined,
            lineRange: rangeRef.current ?? undefined,
          },
        }),
      }),
    [projectId],
  );

  const { messages, sendMessage, stop, status, setMessages } = useChat({
    id: `code-viewer-ask-${projectId}`,
    transport,
    onError(err) {
      setChatError(err.message || "Could not get an answer right now.");
    },
    onFinish() {
      void creditsQuery.refetch();
    },
  });

  const isBusy = status === "submitted" || status === "streaming";

  const submitQuestion = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isBusy || askDisabledReason !== null || outOfCredits) {
        return;
      }
      setChatError(null);
      setInput("");
      void sendMessage({ text: trimmed });
    },
    [askDisabledReason, isBusy, outOfCredits, sendMessage],
  );

  // Handle "Explain" triggered from line selection in the code surface.
  const handledQuestionId = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingQuestion) return;
    if (handledQuestionId.current === pendingQuestion.id) return;
    handledQuestionId.current = pendingQuestion.id;
    onPendingQuestionHandled();
    submitQuestion(pendingQuestion.text);
  }, [onPendingQuestionHandled, pendingQuestion, submitQuestion]);

  // Keep conversation scrolled to latest message.
  useEffect(() => {
    if (activeTab !== "ask") return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [activeTab, messages.length, status]);

  const outline = useMemo(
    () =>
      activeTab === "outline" && isOpen
        ? extractOutline(activeFileContent, activeFileLanguage)
        : [],
    [activeFileContent, activeFileLanguage, activeTab, isOpen],
  );

  const rangeLabel = selectedRange
    ? selectedRange.start === selectedRange.end
      ? `L${selectedRange.start}`
      : `L${selectedRange.start}–L${selectedRange.end}`
    : null;

  const activeFileName = activeFilePath
    ? activeFilePath.split("/").pop() ?? activeFilePath
    : null;

  const canAsk = askDisabledReason === null && !outOfCredits && !isBusy;

  return (
    <div className="bg-card flex h-full min-h-0 flex-col">
      <Tabs
        value={activeTab}
        onValueChange={(value) => onTabChange(value as RightPanelTab)}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        {/* ─── Header with Tabs + Close ──────────────────────────────── */}
        <div className="border-border flex h-10 shrink-0 items-center justify-between gap-2 border-b px-2">
          <TabsList className="h-7">
            <TabsTrigger value="ask" className="gap-1.5 text-xs">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Ask
            </TabsTrigger>
            <TabsTrigger value="outline" className="gap-1.5 text-xs">
              <ListTree className="h-3.5 w-3.5" aria-hidden="true" />
              Outline
              {outline.length > 0 && (
                <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
                  {outline.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <button
            type="button"
            onClick={onClose}
            aria-label="Hide Ask and Outline panel"
            className="text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer rounded p-1 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* ─── ASK TAB ───────────────────────────────────────────────── */}
        <TabsContent
          value="ask"
          className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
        >
          {/* Context chip */}
          {activeFilePath && (
            <div className="border-border flex shrink-0 items-center gap-1.5 border-b px-3 py-1.5 text-[11px]">
              <FileCode2 className="text-muted-foreground h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="text-foreground min-w-0 flex-1 truncate font-mono">
                {activeFileName}
                {rangeLabel ? `:${rangeLabel}` : ""}
              </span>
              {selectedRange && (
                <button
                  type="button"
                  onClick={onClearRange}
                  aria-label="Clear selected line range"
                  className="text-muted-foreground hover:text-foreground cursor-pointer rounded p-0.5"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Out of credits banner */}
          {outOfCredits && (
            <div
              role="alert"
              className="border-border bg-muted/40 flex shrink-0 items-start gap-2 border-b px-3 py-2.5 text-xs"
            >
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cv-cited)]"
                aria-hidden="true"
              />
              <div>
                <p className="text-foreground font-medium">No credits remaining</p>
                <p className="text-muted-foreground mt-0.5 text-[11px]">
                  Each question costs {CHAT_TURN_COST} credit. Claim daily
                  credits from the dashboard to continue asking.
                </p>
              </div>
            </div>
          )}

          {/* Indexing unavailable notice */}
          {!outOfCredits && askDisabledReason && (
            <div className="border-border bg-muted/30 text-muted-foreground shrink-0 border-b px-3 py-2 text-[11px]">
              {askDisabledReason}
            </div>
          )}

          {/* Messages */}
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3"
          >
            {messages.length === 0 ? (
              <div className="space-y-3 pt-2">
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Ask about{" "}
                  <span className="text-foreground font-mono">
                    {activeFileName || "this repository"}
                  </span>
                  {rangeLabel ? ` (${rangeLabel})` : ""}. Answers cite exact
                  file paths and lines you can click to highlight.
                </p>

                <div className="flex flex-col gap-1.5">
                  {activeFilePath && (
                    <button
                      type="button"
                      disabled={!canAsk}
                      onClick={() =>
                        submitQuestion(
                          selectedRange
                            ? `Explain lines ${selectedRange.start}-${selectedRange.end} of ${activeFilePath}.`
                            : `Explain what ${activeFilePath} does and its key functions.`,
                        )
                      }
                      className="border-border hover:bg-accent/50 text-foreground cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {selectedRange
                        ? `Explain selected lines (${rangeLabel})`
                        : "Explain this file"}
                    </button>
                  )}
                  {activeFilePath && (
                    <button
                      type="button"
                      disabled={!canAsk}
                      onClick={() =>
                        submitQuestion(
                          `Identify any edge cases, bugs, or subtle risks in ${activeFilePath}${
                            selectedRange
                              ? ` lines ${selectedRange.start}-${selectedRange.end}`
                              : ""
                          }.`,
                        )
                      }
                      className="border-border hover:bg-accent/50 text-foreground cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Find edge cases or bugs
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canAsk}
                    onClick={() =>
                      submitQuestion(
                        `How does ${activeFileName || "this module"} fit into the rest of the repository?`,
                      )
                    }
                    className="border-border hover:bg-accent/50 text-foreground cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    How does this connect to the repo?
                  </button>
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const text = getMessageText(message);
                const isUser = message.role === "user";
                const citations = isUser
                  ? []
                  : extractCitations(text, availablePaths);

                return (
                  <div
                    key={message.id}
                    className={cn(
                      "rounded-md px-2.5 py-2 text-xs leading-relaxed",
                      isUser
                        ? "bg-accent text-foreground"
                        : "border-border bg-background text-foreground border",
                    )}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{text}</p>
                    ) : (
                      <div className="text-foreground max-w-none space-y-2 leading-[1.6] [overflow-wrap:anywhere] [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-4">
                        <ReactMarkdown components={ASK_MARKDOWN_COMPONENTS}>
                          {text || "…"}
                        </ReactMarkdown>
                      </div>
                    )}

                    {citations.length > 0 && (
                      <div className="border-border mt-2.5 flex flex-wrap gap-1.5 border-t pt-2">
                        {citations.map((cite) => {
                          const shortName =
                            cite.path.split("/").pop() ?? cite.path;
                          return (
                            <button
                              key={`${cite.path}:${cite.line}`}
                              type="button"
                              onClick={() =>
                                onJumpToCitation(cite.path, cite.line)
                              }
                              title={`Open ${cite.path} at line ${cite.line}`}
                              className="cursor-pointer rounded border border-[var(--cv-cited-border)]/45 bg-[var(--cv-cited-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cv-cited)] transition-opacity duration-150 hover:opacity-85"
                            >
                              {shortName}:{cite.line}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isBusy && (
              <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Thinking…</span>
              </div>
            )}

            {chatError && (
              <div
                role="alert"
                className="text-destructive bg-destructive/10 rounded-md px-2.5 py-2 text-[11px]"
              >
                {chatError}
              </div>
            )}
          </div>

          {/* Input composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuestion(input);
            }}
            className="border-border shrink-0 border-t p-2.5"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitQuestion(input);
                }
              }}
              disabled={!canAsk}
              placeholder={
                outOfCredits
                  ? "No credits remaining"
                  : askDisabledReason
                    ? "Indexing required to ask"
                    : rangeLabel
                      ? `Ask about ${rangeLabel}…`
                      : "Ask about this file…"
              }
              className="bg-background border-border text-foreground placeholder:text-muted-foreground w-full resize-none rounded-md border px-2.5 py-2 text-xs outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
                {CHAT_TURN_COST} credit / ask
                {creditsRemaining !== null ? ` · ${creditsRemaining} left` : ""}
              </span>
              <div className="flex items-center gap-1">
                {messages.length > 0 && !isBusy && (
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    className="text-muted-foreground hover:text-foreground cursor-pointer rounded px-1.5 py-1 text-[10px]"
                  >
                    Clear
                  </button>
                )}
                {isBusy ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => stop()}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <Square className="h-3 w-3" aria-hidden="true" />
                    Stop
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!canAsk || !input.trim()}
                    className="h-7 gap-1 px-2.5 text-xs disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
                  >
                    Ask
                    <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          </form>
        </TabsContent>

        {/* ─── OUTLINE TAB ───────────────────────────────────────────── */}
        <TabsContent
          value="outline"
          className="min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
        >
          {!activeFilePath ? (
            <p className="text-muted-foreground p-4 text-xs">
              Open a file to inspect its functions and classes.
            </p>
          ) : outline.length === 0 ? (
            <p className="text-muted-foreground p-4 text-xs">
              No symbols detected in{" "}
              <span className="text-foreground font-mono">{activeFileName}</span>.
            </p>
          ) : (
            <ul className="divide-border/50 divide-y py-1">
              {outline.map((sym) => (
                <li key={`${sym.kind}:${sym.name}:${sym.line}`}>
                  <button
                    type="button"
                    onClick={() => onJumpToLine(sym.line)}
                    className="hover:bg-accent/50 flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    {symbolIcon(sym.kind)}
                    <span className="text-foreground min-w-0 flex-1 truncate font-mono text-xs">
                      {sym.name}
                    </span>
                    <span className="text-muted-foreground shrink-0 font-mono text-[10px] tabular-nums">
                      L{sym.line}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default memo(AskOutlinePanel);
