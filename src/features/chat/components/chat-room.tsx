"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { memo, useEffect, useMemo, useRef, useCallback, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ChevronUp,
  Code2,
  FileCode2,
  FolderGit2,
  Loader2,
  RotateCcw,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/src/shared/components/ui/button";
import { ChatIntro } from "./chat-identity";
import { ChatSources } from "./chat-sources";
import { ChatMessage } from "./chat-message";
import { ChatBranches } from "./chat-branches";
import { ChatInput } from "./chat-input";
import { ChatErrorCard } from "./chat-error";
import { ChatActionsMenu } from "./chat-actions-menu";
import { ChatWorkspace } from "./chat-workspace";
import { IndexingStatusBanner } from "./indexing-status-banner";
import { useChatIndex } from "../lib/use-chat-index";
import {
  CHAT_ERROR_META,
  parseChatError,
  type ChatErrorInfo,
} from "@/src/shared/lib/chat-errors";
import { getStarterChips } from "@/src/features/chat/lib/starter-chips";
import { extractMessageText } from "@/src/shared/lib/message-extractor";
import {
  MAX_CHAT_INPUT_CHARS,
  MAX_CHAT_MESSAGE_CHARS,
} from "@/src/lib/validation/schemas";
import { trpc } from "@/src/lib/trpc/client";
import { consumePendingChatPrompt } from "../lib/pending-prompt";

const MAX_WIRE_MESSAGES = 40;
const MAX_WIRE_CHARS = Math.floor(MAX_CHAT_INPUT_CHARS * 0.85);
const EMPTY_FILES: string[] = [];

/**
 * Keep the trailing window of messages sent to `/api/chat` inside the route's
 * validation caps so conversations with 100+ messages (or after clicking
 * "Load earlier messages") never fail with HTTP 400 "Too many messages".
 */
function trimMessagesForRequest<T>(messages: T[]): T[] {
  if (messages.length === 0) return messages;
  const kept: T[] = [];
  let usedChars = 0;

  for (
    let i = messages.length - 1;
    i >= 0 && kept.length < MAX_WIRE_MESSAGES;
    i--
  ) {
    const msg = messages[i];
    const len = extractMessageText(msg).length;
    // Generated replies may exceed the request schema's per-message cap.
    // Keep the most recent valid turn rather than breaking every follow-up.
    if (
      kept.length > 0 &&
      (len > MAX_CHAT_MESSAGE_CHARS || usedChars + len > MAX_WIRE_CHARS)
    )
      break;
    kept.push(msg);
    usedChars += len;
  }

  return kept.reverse();
}

interface ChatRoomProps {
  chatId: string;
  projectId?: string | null;
  projectName?: string;
  projectEmbeddingStatus?: string | null;
  projectEmbeddingError?: string | null;
  /** Language names, most-shared first — drives the starter chips (F-03). */
  projectLanguages?: string[];
  /** `package.json` dependency names — gates the auth starter chip. */
  projectDependencies?: string[];
  type: "project" | "general";
  title: string;
  /** True when older rows exist beyond the initial page. */
  hasMoreMessages?: boolean;
  messageLimit?: number;
  oldestCursor?: { createdAt: string; id: string } | null;
  /** File path from `?file=` — code viewer's "Ask About This File" (F-09). */
  initialFilePath?: string;
  /** Pre-filled question from `?q=` — dashboard "Ask your codebase" box. */
  initialQuestion?: string;
  initialMessages?: Array<{
    id: string;
    role: "user" | "assistant" | "system";
    content: string;
    relatedFiles?: unknown;
    createdAt: Date;
  }>;
}

/** Concatenate the text parts of a UI message (empty string while streaming). */
function getMessageText(message: {
  parts?: Array<{ type?: string; text?: string }>;
}): string {
  return (message.parts ?? [])
    .filter((p) => p.type === "text")
    .map((p) => p.text ?? "")
    .join("");
}

const RETRIEVAL_PHASE_LABELS: Record<
  "rewriting" | "searching" | "ranking",
  string
> = {
  rewriting: "Reading the conversation…",
  searching: "Searching the repository…",
  ranking: "Preparing the answer…",
};

const GENERAL_CHIPS = [
  "Explain React Server Components",
  "Best practices for REST vs tRPC API design",
  "How does PostgreSQL indexing affect latency?",
  "Compare optimistic locking and transactions",
];

interface ChatComposerProps {
  initialValue: string;
  isLoading: boolean;
  sendDisabled: boolean;
  placeholder: string;
  onStop?: () => void;
  onSubmit: (text: string) => boolean;
}

/**
 * Isolated composer state so typing keystrokes never re-render the message
 * transcript, history sidebar, or actions menu.
 */
const ChatComposer = memo(function ChatComposer({
  initialValue,
  isLoading,
  sendDisabled,
  placeholder,
  onStop,
  onSubmit,
}: ChatComposerProps) {
  const [value, setValue] = useState(initialValue);

  const handleSubmit = useCallback(() => {
    const trimmed = value.trim();
    if (trimmed && onSubmit(trimmed)) setValue("");
  }, [value, onSubmit]);

  return (
    <ChatInput
      value={value}
      onChange={setValue}
      onSubmit={handleSubmit}
      onStop={onStop}
      isLoading={isLoading}
      sendDisabled={sendDisabled}
      placeholder={placeholder}
    />
  );
});

export function ChatRoom({
  chatId,
  projectId,
  projectName,
  projectEmbeddingStatus,
  projectEmbeddingError,
  projectLanguages = [],
  projectDependencies = [],
  type,
  title,
  initialFilePath,
  initialQuestion,
  hasMoreMessages = false,
  messageLimit = 100,
  oldestCursor: initialOldestCursor = null,
  initialMessages = [],
}: ChatRoomProps) {
  const utils = trpc.useUtils();
  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollButton, setShowScrollButton] = useState(false);

  // Optimistic title updated on rename or auto-rename after first turn.
  // Ref prevents stale closures inside useChat's onFinish callback.
  const [displayTitle, setDisplayTitle] = useState(title);
  const displayTitleRef = useRef(title);
  useEffect(() => {
    displayTitleRef.current = displayTitle;
  }, [displayTitle]);

  // Earlier message pagination state (ref guard blocks synchronous double-clicks)
  const [hasMoreOlder, setHasMoreOlder] = useState(hasMoreMessages);
  const [oldestCursor, setOldestCursor] = useState(initialOldestCursor);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const pendingPromptSentRef = useRef(false);

  // Minimal project options for the History sidebar's project filter dropdown.
  const chatOptionsQuery = trpc.project.getChatOptions.useQuery(undefined, {
    staleTime: 60_000,
  });
  const historyProjects = useMemo(
    () =>
      (chatOptionsQuery.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
      })),
    [chatOptionsQuery.data],
  );

  const index = useChatIndex(
    projectId,
    projectEmbeddingStatus,
    projectEmbeddingError,
  );
  const indexingState = index.state;
  const ready = type === "general" || index.ready;
  const [stopped, setStopped] = useState(false);
  const [pendingDraft, setPendingDraft] = useState("");
  const filePath =
    type === "project" &&
    !initialMessages.length &&
    initialFilePath &&
    initialFilePath.length <= 1024
      ? initialFilePath
      : undefined;

  const pendingSourcesRef = useRef<string[]>([]);
  const [liveSources, setLiveSources] = useState<string[]>([]);
  const [sourcesByMessageId, setSourcesByMessageId] = useState<
    Record<string, string[]>
  >(() => {
    const initial: Record<string, string[]> = {};
    for (const m of initialMessages) {
      if (Array.isArray(m.relatedFiles) && m.relatedFiles.length > 0) {
        initial[m.id] = m.relatedFiles as string[];
      }
    }
    return initial;
  });

  const [retrievalPhase, setRetrievalPhase] = useState<
    "rewriting" | "searching" | "ranking"
  >("searching");

  // Pre-fill input from ?q= (dashboard ask box) or ?file= (F-09) on a fresh
  // conversation only. Clamped to MAX_CHAT_MESSAGE_CHARS (20,000). Never
  // auto-submits from URL params so refreshing cannot double-charge credits.
  const initialComposerValue = useMemo(() => {
    if (initialMessages.length > 0) return "";
    if (initialQuestion?.trim()) {
      return initialQuestion.trim().slice(0, MAX_CHAT_MESSAGE_CHARS);
    }
    if (filePath) {
      return `Explain the role and key functions in "${filePath}".`;
    }
    return "";
  }, [initialMessages.length, initialQuestion, filePath]);

  const initialChatMessages = useMemo(
    () =>
      initialMessages.map((m) => ({
        id: m.id,
        role: m.role,
        parts: [{ type: "text" as const, text: m.content }],
      })),
    [initialMessages],
  );

  const [chatError, setChatError] = useState<ChatErrorInfo | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: {
          chatId,
          projectId: projectId ?? undefined,
          mode: type,
        },
        prepareSendMessagesRequest: ({
          id,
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
            id,
            // Only text is used by the model. Avoid resending citation lists
            // and SDK metadata with every follow-up.
            messages: trimMessagesForRequest(reqMessages).map((message) => ({
              role: message.role,
              content: extractMessageText(message),
            })),
            filePath: reqMessages.length === 1 ? filePath : undefined,
            trigger,
            messageId,
          },
        }),
      }),
    [chatId, projectId, type, filePath],
  );

  const { messages, setMessages, sendMessage, regenerate, stop, status } =
    useChat({
      id: chatId,
      throttle: 50,
      transport,
      messages: initialChatMessages,
      onError(err) {
        const error = parseChatError(err);
        setChatError(error);
        if (error?.code === "project_not_ready") index.refresh();
        pendingSourcesRef.current = [];
        setLiveSources([]);
      },
      onFinish({ message, isAbort, isError, isDisconnect, finishReason }) {
        const finishedSources = [...pendingSourcesRef.current];
        pendingSourcesRef.current = [];

        // Refresh sidebar counts/timestamps even on aborted/failed turns
        // because the user message is already persisted server-side.
        void utils.chat.getAll.invalidate();
        void utils.project.getCredits.invalidate();

        if (isAbort || isError) {
          if (isAbort) setStopped(true);
          setLiveSources([]);
          return;
        }

        const isIncomplete =
          isDisconnect ||
          !finishReason ||
          (finishReason !== "stop" && finishReason !== "length");

        if (isIncomplete) {
          setLiveSources([]);
          setChatError((prev) => {
            if (prev) return prev;
            if (finishReason === "content-filter") {
              return {
                code: "model_error",
                title: "Response stopped",
                message:
                  "The AI stopped this response due to a content filter before finishing. Try rephrasing your question.",
                retryable: true,
              };
            }
            if (finishReason === "error") {
              return {
                code: "model_error",
                title: CHAT_ERROR_META.model_error.title,
                message:
                  "The reply was interrupted before it could be saved. Try again.",
                retryable: true,
              };
            }
            return {
              code: "network",
              title: "Response interrupted",
              message:
                "The connection closed before the reply was saved. Try again.",
              retryable: true,
            };
          });
          return;
        }

        // Lock the live citations onto the completed assistant message ID so
        // sources never disappear when `isLoading` flips back to false.
        if (finishedSources.length > 0 && message?.id) {
          setSourcesByMessageId((prev) => ({
            ...prev,
            [message.id]: finishedSources,
          }));
        }

        // Refresh auto-generated chat title via lightweight endpoint.
        if (
          displayTitleRef.current === "General Chat" ||
          displayTitleRef.current === "Project Chat"
        ) {
          void utils.chat.getTitle
            .fetch({ chatId })
            .then((fresh) => {
              if (fresh?.title) setDisplayTitle(fresh.title);
            })
            .catch(() => {});
        }
      },
      onData(event) {
        const data = event.data as
          { type?: string; value?: string; files?: unknown } | null | undefined;
        if (event.type === "data-status" && data?.type === "status") {
          const value = data.value;
          if (
            value === "rewriting" ||
            value === "searching" ||
            value === "ranking"
          ) {
            setRetrievalPhase(value);
          }
        }
        if (event.type === "data-sources" && Array.isArray(data?.files)) {
          const files = data.files.filter(
            (f): f is string => typeof f === "string",
          );
          pendingSourcesRef.current = files;
          setLiveSources(files);
        }
      },
    });

  const isLoading = status === "streaming" || status === "submitted";
  const lastMsg = messages[messages.length - 1];

  // Also bind live sources immediately once the streaming assistant message ID exists
  useEffect(() => {
    if (
      lastMsg?.role === "assistant" &&
      pendingSourcesRef.current.length > 0 &&
      !sourcesByMessageId[lastMsg.id]
    ) {
      const locked = [...pendingSourcesRef.current];
      setSourcesByMessageId((prev) => ({ ...prev, [lastMsg.id]: locked }));
    }
  }, [lastMsg, sourcesByMessageId]);

  const sending = useRef(false);
  const submit = useCallback(
    (text?: string) => {
      if (!ready || sending.current || isLoading) return false;
      sending.current = true;
      pendingSourcesRef.current = [];
      setLiveSources([]);
      setRetrievalPhase("searching");
      setChatError(null);
      setStopped(false);
      isNearBottomRef.current = true;
      const turn = text === undefined ? regenerate() : sendMessage({ text });
      void turn
        .catch((err) => setChatError(parseChatError(err)))
        .finally(() => {
          sending.current = false;
        });
      return true;
    },
    [ready, isLoading, regenerate, sendMessage],
  );

  // An intervening re-index must not drop the question or silently send it
  // later. Keep the draft editable until the user decides to submit it.
  useEffect(() => {
    if (pendingPromptSentRef.current || initialMessages.length > 0) return;
    const pending = consumePendingChatPrompt(chatId);
    if (!pending) return;
    pendingPromptSentRef.current = true;
    if (ready) submit(pending);
    else setPendingDraft(pending);
  }, [chatId, initialMessages.length, ready, submit]);

  const loadEarlierMessages = async () => {
    if (!oldestCursor || loadingOlder || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    // Keep the user anchored at the top instead of letting the auto-scroll
    // effect snap back to the latest message after prepending.
    isNearBottomRef.current = false;
    const el = scrollRef.current;

    try {
      const page = await utils.chat.getMessages.fetch({
        chatId,
        beforeCreatedAt: oldestCursor.createdAt,
        beforeId: oldestCursor.id,
        limit: messageLimit,
      });

      setSourcesByMessageId((prev) => {
        const next = { ...prev };
        for (const m of page.messages) {
          if (Array.isArray(m.relatedFiles) && m.relatedFiles.length > 0) {
            next[m.id] = m.relatedFiles as string[];
          }
        }
        return next;
      });

      const previousTop = el?.scrollTop ?? 0;
      const previousHeight = el?.scrollHeight ?? 0;
      setMessages((current) => {
        const existingIds = new Set(current.map((m) => m.id));
        const prepended = page.messages
          .filter((m) => !existingIds.has(m.id))
          .map((m) => ({
            id: m.id,
            role: m.role as "user" | "assistant" | "system",
            parts: [{ type: "text" as const, text: m.content }],
          }));
        return [...prepended, ...current];
      });

      setHasMoreOlder(page.hasMoreMessages);
      setOldestCursor(page.oldestCursor);

      // Keep the user's current reading position after prepending messages
      requestAnimationFrame(() => {
        if (el) {
          el.scrollTop = previousTop + el.scrollHeight - previousHeight;
        }
      });
    } catch {
      toast.error("Could not load earlier messages");
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollButton(!nearBottom);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    )?.matches;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: reduced ? "auto" : behavior,
    });
    isNearBottomRef.current = true;
    setShowScrollButton(false);
  }, []);

  useEffect(() => {
    if (isNearBottomRef.current) {
      scrollToBottom("auto");
    }
  }, [messages, status, scrollToBottom]);

  const getRelatedFiles = useCallback(
    (
      message: { id: string; parts?: Array<{ type?: string; data?: unknown }> },
      isLiveMessage: boolean,
    ): string[] => {
      const stored = sourcesByMessageId[message.id];
      if (stored && stored.length > 0) return stored;
      const partFiles = (message.parts ?? []).find(
        (p) => p.type === "data-sources",
      )?.data as { files?: unknown } | undefined;
      if (Array.isArray(partFiles?.files)) {
        const files = partFiles.files.filter(
          (f): f is string => typeof f === "string",
        );
        if (files.length > 0) return files;
      }
      if (isLiveMessage && liveSources.length > 0) return liveSources;
      return EMPTY_FILES;
    },
    [sourcesByMessageId, liveSources],
  );

  const exportMessages = useMemo(
    () =>
      messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: getMessageText(m),
          relatedFiles: getRelatedFiles(
            m,
            m.id === lastMsg?.id && m.role === "assistant" && isLoading,
          ),
        })),
    [messages, getRelatedFiles, lastMsg?.id, isLoading],
  );

  const isRetrieving = isLoading && lastMsg?.role === "user";
  const pendingLabel =
    type === "general"
      ? "Preparing the answer…"
      : RETRIEVAL_PHASE_LABELS[retrievalPhase];
  const canResume =
    !isLoading &&
    !chatError &&
    (stopped ||
      (lastMsg?.role === "user" && lastMsg.id === initialMessages.at(-1)?.id));

  const starterChips =
    type === "project"
      ? getStarterChips(projectLanguages, projectDependencies)
      : GENERAL_CHIPS;

  const showIndexingBanner =
    type === "project" &&
    projectId &&
    indexingState &&
    indexingState.status !== "completed";

  return (
    <ChatWorkspace
      history={{
        activeChatId: chatId,
        projects: historyProjects,
        onActiveRenamed: setDisplayTitle,
      }}
      header={
        <div className="min-w-0 flex-1">
          <h1
            title={displayTitle}
            className="font-gv-display truncate text-base font-semibold tracking-tight sm:text-lg"
          >
            {displayTitle}
          </h1>
          {projectId && projectName && (
            <div className="text-muted-foreground flex items-center gap-3 text-xs">
              <Link
                href={`/dashboard/user-project/${projectId}`}
                className="hover:text-foreground inline-flex min-w-0 items-center gap-1.5"
              >
                <FolderGit2 className="size-3.5 shrink-0" />
                <span className="truncate">{projectName}</span>
              </Link>
              {indexingState?.status === "completed" && (
                <span className="hidden items-center gap-1.5 sm:inline-flex">
                  <span className="size-1.5 rounded-full bg-emerald-500" />{" "}
                  Indexed
                </span>
              )}
            </div>
          )}
        </div>
      }
      actions={
        <>
          {projectId && (
            <>
              <ChatSources
                chatId={chatId}
                projectId={projectId}
                messages={exportMessages}
                hasMore={hasMoreOlder}
              />
              <Button
                asChild
                size="sm"
                variant="outline"
                className="size-9 rounded-lg p-0 sm:w-auto sm:px-3"
              >
                <Link aria-label="Open code" href={`/code-viewer/${projectId}`}>
                  <Code2 />
                  <span className="hidden sm:inline">Open code</span>
                </Link>
              </Button>
            </>
          )}
          <ChatActionsMenu
            chatId={chatId}
            title={displayTitle}
            variant="header"
            messages={exportMessages}
            projectName={projectName}
            isActive
            onRenamed={setDisplayTitle}
          />
        </>
      }
    >
      {/* Live indexing banner when project is pending/processing/partial/failed */}
      {showIndexingBanner && indexingState && (
        <div className="border-border bg-muted/20 shrink-0 border-b px-4 py-2">
          <div className="mx-auto max-w-3xl">
            <IndexingStatusBanner
              projectName={projectName}
              state={indexingState}
              onGenerate={index.start}
              onCancel={index.cancel}
              busy={index.busy || isLoading}
              compact
            />
          </div>
        </div>
      )}

      {/* Messages transcript */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto"
          role="log"
          aria-live="polite"
          aria-busy={isLoading}
        >
          {hasMoreOlder && messages.length > 0 && (
            <div className="mx-auto flex max-w-3xl justify-center px-4 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingOlder}
                onClick={() => void loadEarlierMessages()}
                className="h-8 cursor-pointer gap-1.5 rounded-full text-xs"
              >
                {loadingOlder ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" />
                )}
                Load earlier messages
              </Button>
            </div>
          )}

          {messages.length === 0 && !isRetrieving ? (
            <div className="flex min-h-full items-center justify-center p-6">
              <div className="w-full max-w-2xl">
                <ChatIntro>
                  {type === "project"
                    ? `Explore ${projectName ?? "your codebase"}`
                    : "What are you building?"}
                </ChatIntro>
                <ChatBranches
                  prompts={starterChips}
                  onSelect={submit}
                  disabled={!ready || isLoading}
                />
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl pt-2 pb-6 sm:pt-5">
              {messages.map((m, i) => {
                const isLastMsg = i === messages.length - 1;
                const isLiveAssistantMsg =
                  isLastMsg && m.role === "assistant" && isLoading;

                return (
                  <ChatMessage
                    key={m.id}
                    role={m.role as "user" | "assistant" | "system"}
                    content={getMessageText(m)}
                    relatedFiles={getRelatedFiles(m, isLiveAssistantMsg)}
                    projectId={projectId}
                    isStreaming={isLiveAssistantMsg}
                    pendingLabel={isLiveAssistantMsg ? pendingLabel : undefined}
                  />
                );
              })}

              {isRetrieving && (
                <ChatMessage
                  role="assistant"
                  content=""
                  isStreaming
                  pendingLabel={pendingLabel}
                />
              )}
              {canResume && (
                <div className="text-muted-foreground flex items-center gap-3 px-4 py-2 text-sm">
                  <span>{stopped ? "Response stopped" : "No reply saved"}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!ready}
                    onClick={() => submit()}
                  >
                    <RotateCcw className="size-3.5" />
                    Try again
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scroll-to-bottom button */}
        {showScrollButton && (
          <div className="pointer-events-none absolute right-0 bottom-4 left-0 flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => scrollToBottom("smooth")}
              className="border-border pointer-events-auto h-8 cursor-pointer gap-1 rounded-full border shadow-md"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Jump to latest
            </Button>
          </div>
        )}
      </div>

      {/* Error banner */}
      {chatError && (
        <ChatErrorCard
          error={chatError}
          onRetry={() => submit()}
          retryDisabled={!ready || isLoading}
          onDismiss={() => setChatError(null)}
        />
      )}

      {/* Composer */}
      <footer className="shrink-0 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
        <div className="mx-auto max-w-3xl">
          {filePath && !messages.length && (
            <span className="text-muted-foreground mb-2 flex min-w-0 items-center gap-2 text-xs">
              <FileCode2 className="size-4 shrink-0" />
              <span className="truncate">{filePath}</span>
            </span>
          )}
          <ChatComposer
            key={pendingDraft ? "draft" : "initial"}
            initialValue={pendingDraft || initialComposerValue}
            onSubmit={submit}
            sendDisabled={!ready}
            onStop={stop}
            isLoading={isLoading}
            placeholder={
              type === "project"
                ? `Ask about ${projectName ?? "the codebase"}...`
                : "Ask a question…"
            }
          />
        </div>
      </footer>
    </ChatWorkspace>
  );
}
