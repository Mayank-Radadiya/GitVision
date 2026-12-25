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
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import {
  AlertTriangle,
  Box,
  Braces,
  Code2,
  CornerDownLeft,
  FileCode2,
  FolderGit2,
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
import { safeMarkdownHref } from "@/shared/lib/url";
import { trpc } from "@/src/lib/trpc/client";
import { CHAT_TURN_COST } from "@/src/lib/credits-constants";
import { describeAskContext } from "./ask-context";
import { extractOutline, type SymbolKind } from "./outline";
import type { LineRange } from "./code-surface";
import { ChatErrorCard } from "@/src/features/chat/components/chat-error";
import {
  parseChatError,
  type ChatErrorInfo,
} from "@/src/shared/lib/chat-errors";
import { MAX_CHAT_MESSAGE_CHARS } from "@/src/lib/validation/schemas";
import { trimMessagesForRequest } from "@/src/features/chat/lib/request-messages";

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
    const safeHref = safeMarkdownHref(href);
    if (!safeHref) return <span>{children}</span>;
    const isExternal = /^https?:\/\//i.test(safeHref);
    return (
      <a
        href={safeHref}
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
    if (
      !rawPath ||
      !Number.isSafeInteger(line) ||
      line < 1 ||
      line > 2147483647
    )
      continue;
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
      return (
        <Box className={cn(cls, "text-[var(--cv-cited)]")} aria-hidden="true" />
      );
    case "interface":
    case "type":
      return (
        <Type className={cn(cls, "text-foreground/80")} aria-hidden="true" />
      );
    case "enum":
      return (
        <Braces
          className={cn(cls, "text-muted-foreground")}
          aria-hidden="true"
        />
      );
    default:
      return (
        <Code2
          className={cn(cls, "text-muted-foreground")}
          aria-hidden="true"
        />
      );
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
  const [chatError, setChatError] = useState<ChatErrorInfo | null>(null);
  const [savedChatId, setSavedChatId] = useState<string | null>(null);
  const chatIdRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const [opening, setOpening] = useState(false);
  const [stopped, setStopped] = useState(false);
  const utils = trpc.useUtils();
  const createChat = trpc.chat.create.useMutation();
  const scrollRef = useRef<HTMLDivElement>(null);

  // Refs keep the transport stable while always sending current file/range.
  const filePathRef = useRef<string | null>(activeFilePath);
  const rangeRef = useRef<LineRange | null>(selectedRange);
  const requestContextRef = useRef<{
    filePath: string | null;
    range: LineRange | null;
  }>({ filePath: activeFilePath, range: selectedRange });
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
            chatId: chatIdRef.current,
            messages: trimMessagesForRequest(reqMessages).map((message) => ({
              role: message.role,
              content: getMessageText(message),
            })),
            trigger,
            messageId,
            filePath: requestContextRef.current.filePath ?? undefined,
            lineRange: requestContextRef.current.range ?? undefined,
          },
        }),
      }),
    [projectId],
  );

  const { messages, sendMessage, regenerate, stop, status, setMessages } =
    useChat({
      id: `code-viewer-ask-${projectId}`,
      transport,
      onError(err) {
        setChatError(parseChatError(err));
        void creditsQuery.refetch();
      },
      onFinish({ isAbort, isError, isDisconnect, finishReason }) {
        void creditsQuery.refetch();
        void utils.chat.getAll.invalidate();
        if (isAbort) setStopped(true);
        else if (
          !isError &&
          (isDisconnect ||
            (finishReason !== "stop" && finishReason !== "length"))
        ) {
          setChatError(
            parseChatError(
              new Error(
                "The reply was interrupted before it could be saved. Try again.",
              ),
            ),
          );
        }
      },
    });

  const isBusy = opening || status === "submitted" || status === "streaming";

  const submitQuestion = useCallback(
    async (text?: string) => {
      const trimmed = text?.trim();
      if (
        (text !== undefined && !trimmed) ||
        (trimmed && trimmed.length > MAX_CHAT_MESSAGE_CHARS) ||
        sendingRef.current ||
        isBusy ||
        askDisabledReason !== null ||
        outOfCredits
      ) {
        return;
      }
      const context = trimmed
        ? { filePath: filePathRef.current, range: rangeRef.current }
        : requestContextRef.current;
      const contextLabel = context.filePath
        ? `${context.filePath}${context.range ? `:${context.range.start}-${context.range.end}` : ""}`
        : "Entire repository";
      const question = trimmed
        ? `${trimmed}\n\nContext: ${contextLabel}`
        : undefined;
      if (question && question.length > MAX_CHAT_MESSAGE_CHARS) {
        setChatError(
          parseChatError(
            JSON.stringify({
              code: "invalid_request",
              message:
                "Shorten your question to leave room for the file context.",
            }),
          ),
        );
        return;
      }
      requestContextRef.current = context;
      sendingRef.current = true;
      setChatError(null);
      setStopped(false);
      try {
        if (!chatIdRef.current) {
          setOpening(true);
          const chat = await createChat.mutateAsync({
            type: "project",
            projectId,
            title: trimmed?.replace(/\s+/g, " ").slice(0, 80),
          });
          chatIdRef.current = chat.id;
          setSavedChatId(chat.id);
          void utils.chat.getAll.invalidate();
        }
        if (trimmed) {
          setInput("");
          await sendMessage({ text: question! });
        } else await regenerate();
      } catch (error) {
        setChatError(parseChatError(error));
      } finally {
        sendingRef.current = false;
        setOpening(false);
        void creditsQuery.refetch();
      }
    },
    [
      askDisabledReason,
      isBusy,
      outOfCredits,
      sendMessage,
      regenerate,
      createChat,
      projectId,
      utils,
      creditsQuery,
    ],
  );

  // Handle "Explain" triggered from line selection in the code surface.
  const handledQuestionId = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingQuestion) return;
    if (handledQuestionId.current === pendingQuestion.id) return;
    handledQuestionId.current = pendingQuestion.id;
    onPendingQuestionHandled();
    if (!isBusy && !outOfCredits && !askDisabledReason)
      void submitQuestion(pendingQuestion.text);
    else setInput(pendingQuestion.text);
  }, [
    onPendingQuestionHandled,
    pendingQuestion,
    submitQuestion,
    isBusy,
    outOfCredits,
    askDisabledReason,
  ]);

  // Keep conversation scrolled to latest message.
  useEffect(() => {
    if (activeTab !== "ask") return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, [activeTab, messages.length, status]);

  const outline = useMemo(
    () =>
      activeTab === "outline" && isOpen
        ? extractOutline(activeFileContent, activeFileLanguage)
        : [],
    [activeFileContent, activeFileLanguage, activeTab, isOpen],
  );

  const askContext = useMemo(
    () => describeAskContext(activeFilePath, selectedRange),
    [activeFilePath, selectedRange],
  );
  const activeFileName = askContext.fileName;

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
            className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring cursor-pointer rounded p-1 transition-colors outline-none focus-visible:ring-1"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* ─── ASK TAB ───────────────────────────────────────────────── */}
        <TabsContent
          value="ask"
          className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
        >
          {/* Explicit context chip (always visible: repo, file, or line selection) */}
          <div
            role="region"
            aria-label={`Ask context: ${askContext.label}`}
            className="border-border flex shrink-0 items-center gap-1.5 border-b px-3 py-1.5 text-[11px]"
          >
            {activeFilePath ? (
              <FileCode2
                className="text-muted-foreground h-3 w-3 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <FolderGit2
                className="text-muted-foreground h-3 w-3 shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="text-muted-foreground shrink-0">Context:</span>
            <span
              title={activeFilePath ?? "Entire repository"}
              className={cn(
                "text-foreground min-w-0 flex-1 truncate font-medium",
                activeFilePath && "font-mono",
              )}
            >
              {askContext.label}
            </span>
            {selectedRange && (
              <button
                type="button"
                onClick={onClearRange}
                aria-label="Clear selected line range"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring cursor-pointer rounded p-0.5 transition-colors duration-150 outline-none focus-visible:ring-1"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="border-border text-muted-foreground flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-[11px]">
            <span>
              {savedChatId
                ? "Conversation saved in Chat"
                : "Questions and replies are saved in Chat"}
            </span>
            {savedChatId && !isBusy && (
              <Link
                href={`/chat/${savedChatId}`}
                className="text-foreground focus-visible:ring-ring rounded font-medium underline underline-offset-2 focus-visible:ring-2"
              >
                Continue in Chat
              </Link>
            )}
          </div>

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
                <p className="text-foreground font-medium">
                  No credits remaining
                </p>
                <p className="text-muted-foreground mt-0.5 text-[11px]">
                  Each question costs {CHAT_TURN_COST} credit. Check your
                  balance and daily claim to continue asking.{" "}
                  <Link
                    href="/settings"
                    className="underline underline-offset-2"
                  >
                    View credits
                  </Link>
                </p>
              </div>
            </div>
          )}

          {/* Indexing unavailable notice */}
          {!outOfCredits && askDisabledReason && (
            <div className="border-border bg-muted/30 text-muted-foreground shrink-0 border-b px-3 py-2 text-[11px]">
              {askDisabledReason}{" "}
              <Link
                href={`/dashboard/user-project/${projectId}`}
                className="underline underline-offset-2"
              >
                View index status
              </Link>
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
                  <span
                    className={cn(
                      "text-foreground font-medium",
                      activeFilePath && "font-mono",
                    )}
                  >
                    {askContext.label}
                  </span>
                  . Answers cite exact file paths and lines you can click to
                  highlight.
                </p>

                <div className="flex flex-col gap-1.5">
                  {askContext.suggestions.map((suggestion) => (
                    <button
                      key={suggestion.label}
                      type="button"
                      disabled={!canAsk}
                      onClick={() => submitQuestion(suggestion.prompt)}
                      className="border-border hover:bg-accent/50 text-foreground cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {suggestion.label}
                    </button>
                  ))}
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
                <Loader2
                  className="h-3 w-3 motion-safe:animate-spin"
                  aria-hidden="true"
                />
                <span>{opening ? "Opening conversation…" : "Thinking…"}</span>
              </div>
            )}

            {chatError && (
              <ChatErrorCard
                error={chatError}
                projectId={projectId}
                retryDisabled={!canAsk}
                onRetry={() => {
                  void submitQuestion(messages.length ? undefined : input);
                }}
                onDismiss={() => setChatError(null)}
              />
            )}
            {stopped && !isBusy && !chatError && (
              <div
                role="status"
                className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs"
              >
                Response stopped. The partial reply is not saved.
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canAsk}
                  onClick={() => {
                    void submitQuestion();
                  }}
                >
                  Try again
                </Button>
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
            <label
              htmlFor={`code-viewer-ask-input-${projectId}`}
              className="sr-only"
            >
              Ask a question about {askContext.label}
            </label>
            <textarea
              id={`code-viewer-ask-input-${projectId}`}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  submitQuestion(input);
                }
              }}
              disabled={askDisabledReason !== null || outOfCredits}
              maxLength={MAX_CHAT_MESSAGE_CHARS}
              placeholder={
                outOfCredits
                  ? "No credits remaining"
                  : askDisabledReason
                    ? "Indexing required to ask"
                    : askContext.placeholder
              }
              className="bg-background border-border text-foreground placeholder:text-muted-foreground focus:ring-ring w-full resize-none rounded-md border px-2.5 py-2 text-xs outline-none focus:ring-1 disabled:opacity-50"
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
                    onClick={() => {
                      setMessages([]);
                      chatIdRef.current = null;
                      setSavedChatId(null);
                      setChatError(null);
                      setStopped(false);
                    }}
                    className="text-muted-foreground hover:text-foreground cursor-pointer rounded px-1.5 py-1 text-[10px]"
                  >
                    New chat
                  </button>
                )}
                {isBusy ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => stop()}
                    disabled={opening}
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
                    className="disabled:bg-muted disabled:text-muted-foreground h-7 gap-1 px-2.5 text-xs disabled:opacity-100"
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
              <span className="text-foreground font-mono">
                {activeFileName}
              </span>
              .
            </p>
          ) : (
            <ul className="divide-border/50 divide-y py-1">
              {outline.map((sym) => (
                <li key={`${sym.kind}:${sym.name}:${sym.line}`}>
                  <button
                    type="button"
                    onClick={() => onJumpToLine(sym.line)}
                    className="hover:bg-accent/50 focus-visible:ring-ring flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left transition-colors outline-none focus-visible:ring-1 focus-visible:ring-inset"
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

// Reset the durable conversation if this panel is reused for another project.
// File and line selection changes within one project retain the conversation.
export default memo(function ProjectAskOutlinePanel(
  props: AskOutlinePanelProps,
) {
  return <AskOutlinePanel key={props.projectId} {...props} />;
});
