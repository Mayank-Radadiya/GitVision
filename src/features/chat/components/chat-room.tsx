"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  Code2,
  FolderGit2,
  History,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Sparkles,
  ChevronUp,
} from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import toast from "react-hot-toast";
import { Button } from "@/src/shared/components/ui/button";
import { Badge } from "@/src/shared/components/ui/badge";
import { ChatMessage } from "./chat-message";
import { ChatInput } from "./chat-input";
import { ChatErrorCard } from "./chat-error";
import { ChatActionsMenu } from "./chat-actions-menu";
import { ChatHistoryList } from "./chat-history-list";
import {
  IndexingStatusBanner,
  type IndexingStateInfo,
} from "./indexing-status-banner";
import {
  CHAT_ERROR_META,
  parseChatError,
  type ChatErrorInfo,
} from "@/src/shared/lib/chat-errors";
import { getStarterChips } from "@/src/features/chat/lib/starter-chips";
import {
  isTerminalStatus,
  type IndexingProgressEvent,
} from "@/src/lib/embedding-progress";
import { extractMessageText } from "@/src/shared/lib/message-extractor";
import {
  MAX_CHAT_INPUT_CHARS,
  MAX_CHAT_MESSAGE_CHARS,
} from "@/src/lib/validation/schemas";
import { trpc } from "@/src/lib/trpc/client";
import { logger } from "@/src/lib/logger";
import {
  fetchEmbeddingStatus,
  invalidateEmbeddingStatus,
} from "../lib/embedding-cache";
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

  for (let i = messages.length - 1; i >= 0 && kept.length < MAX_WIRE_MESSAGES; i--) {
    const msg = messages[i];
    const len = extractMessageText(msg).length;
    if (kept.length > 0 && usedChars + len > MAX_WIRE_CHARS) break;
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
  rewriting: "Rewriting query with conversation context...",
  searching: "Searching repository source code...",
  ranking: "Ranking relevant code chunks...",
};

const GENERAL_CHIPS = [
  "Explain React Server Components",
  "Best practices for REST vs tRPC API design",
  "How does PostgreSQL indexing affect latency?",
  "Compare optimistic locking and transactions",
];

function RetrievalSkeleton({
  phase = "searching",
}: {
  phase?: "rewriting" | "searching" | "ranking";
}) {
  return (
    <div className="flex gap-3 px-4 py-5" role="status" aria-live="polite">
      <div className="border-primary/20 bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
        <Sparkles className="h-4 w-4 animate-pulse" />
      </div>
      <div className="flex max-w-[85%] flex-1 flex-col items-start gap-1.5">
        <span className="text-muted-foreground text-xs font-medium">
          GitVision AI
        </span>
        <div className="border-border bg-card w-full max-w-md rounded-2xl rounded-tl-sm border px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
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
            <span className="text-muted-foreground text-xs">
              {RETRIEVAL_PHASE_LABELS[phase]}
            </span>
          </div>
          <div className="mt-3 space-y-2">
            <div className="bg-muted h-2.5 w-4/5 animate-pulse rounded-full" />
            <div
              className="bg-muted/70 h-2.5 w-3/5 animate-pulse rounded-full"
              style={{ animationDelay: "120ms" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface ChatComposerProps {
  initialValue: string;
  isLoading: boolean;
  placeholder: string;
  onStop?: () => void;
  onSubmit: (text: string) => void;
}

/**
 * Isolated composer state so typing keystrokes never re-render the message
 * transcript, history sidebar, or actions menu.
 */
const ChatComposer = memo(function ChatComposer({
  initialValue,
  isLoading,
  placeholder,
  onStop,
  onSubmit,
}: ChatComposerProps) {
  const [value, setValue] = useState(initialValue);

  const handleSubmit = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setValue("");
    onSubmit(trimmed);
  }, [value, onSubmit]);

  return (
    <ChatInput
      value={value}
      onChange={setValue}
      onSubmit={handleSubmit}
      onStop={onStop}
      isLoading={isLoading}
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
  const router = useRouter();
  const utils = trpc.useUtils();
  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollButton, setShowScrollButton] = useState(false);

  // Collapsible desktop history rail + mobile slide-over drawer
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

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

  // Live project indexing state (verifies stale rows + supports retry/re-index)
  const [indexingState, setIndexingState] = useState<IndexingStateInfo | null>(
    projectId && projectEmbeddingStatus
      ? {
          status: projectEmbeddingStatus,
          progress: projectEmbeddingStatus === "completed" ? 100 : 0,
          error: projectEmbeddingError ?? null,
        }
      : null,
  );
  const [sseProjectId, setSseProjectId] = useState<string | null>(null);

  // Tracks first token + retrieval phase + persistent citation map keyed by message ID
  const hasFirstTokenRef = useRef(false);
  const [hasFirstToken, setHasFirstToken] = useState(false);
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
    if (initialFilePath) {
      return `Explain the role and key functions in "${initialFilePath}".`;
    }
    return "";
  }, [initialMessages.length, initialQuestion, initialFilePath]);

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
            messages: trimMessagesForRequest(reqMessages),
            trigger,
            messageId,
          },
        }),
      }),
    [chatId, projectId, type],
  );

  const { messages, setMessages, sendMessage, regenerate, stop, status } =
    useChat({
      id: chatId,
      throttle: 50,
      transport,
      messages: initialChatMessages,
      onError(err) {
        setChatError(parseChatError(err));
        hasFirstTokenRef.current = false;
        setHasFirstToken(false);
        pendingSourcesRef.current = [];
        setLiveSources([]);
      },
      onFinish({ message, isAbort, isError, isDisconnect, finishReason }) {
        hasFirstTokenRef.current = false;
        setHasFirstToken(false);

        const finishedSources = [...pendingSourcesRef.current];
        pendingSourcesRef.current = [];

        // Refresh sidebar counts/timestamps even on aborted/failed turns
        // because the user message is already persisted server-side.
        void utils.chat.getAll.invalidate();

        if (isAbort || isError) {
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
                  "The AI response was interrupted before finishing and was not saved. Your credit was refunded — please try again.",
                retryable: true,
              };
            }
            return {
              code: "network",
              title: "Response interrupted",
              message:
                "The AI response ended before completing and was not saved. Your credit was refunded — please try again.",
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
          | { type?: string; value?: string; files?: unknown }
          | null
          | undefined;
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

  // Verify live project indexing state on mount (cached + abortable).
  useEffect(() => {
    if (type !== "project" || !projectId) return;
    const controller = new AbortController();

    const loadStatus = async () => {
      try {
        const data = await fetchEmbeddingStatus(projectId, {
          signal: controller.signal,
        });
        if (!data || controller.signal.aborted) return;
        setIndexingState({
          status: data.status,
          progress: data.progress,
          error: data.error,
          indexedFileCount: data.indexedFileCount,
          totalFileCount: data.totalFileCount,
        });
        if (data.status === "processing") setSseProjectId(projectId);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    };

    void loadStatus();
    return () => controller.abort();
  }, [type, projectId]);

  // Live SSE progress while indexing inside chat room (with snapshot fallback on error)
  useEffect(() => {
    if (!sseProjectId) return;
    const activeProjectId = sseProjectId;
    const controller = new AbortController();

    const readSnapshot = async () => {
      try {
        invalidateEmbeddingStatus(activeProjectId);
        const data = await fetchEmbeddingStatus(activeProjectId, {
          signal: controller.signal,
          skipCache: true,
        });
        if (!data || controller.signal.aborted) return;
        setIndexingState({
          status: data.status,
          progress: data.progress,
          error: data.error,
          indexedFileCount: data.indexedFileCount,
          totalFileCount: data.totalFileCount,
        });
        if (isTerminalStatus(data.status)) {
          setSseProjectId(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSseProjectId(null);
        }
      }
    };

    const source = new EventSource(
      `/api/embeddings/progress?projectId=${encodeURIComponent(activeProjectId)}`,
    );

    source.onmessage = (message) => {
      let event: IndexingProgressEvent;
      try {
        event = JSON.parse(message.data) as IndexingProgressEvent;
      } catch {
        return;
      }
      setIndexingState({
        status: event.status,
        progress: event.percentage ?? 0,
        error: event.error,
        indexedFileCount: event.indexedFileCount ?? 0,
        totalFileCount: event.totalFileCount ?? 0,
      });
      if (isTerminalStatus(event.status)) {
        invalidateEmbeddingStatus(activeProjectId);
        source.close();
        setSseProjectId(null);
      }
    };

    source.onerror = () => {
      source.close();
      void readSnapshot();
    };

    return () => {
      controller.abort();
      source.close();
    };
  }, [sseProjectId]);

  const startIndexing = async () => {
    if (!projectId) return;
    invalidateEmbeddingStatus(projectId);
    setIndexingState({ status: "processing", progress: 0 });
    setSseProjectId(projectId);
    try {
      const res = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to start indexing");
      }
    } catch (err) {
      invalidateEmbeddingStatus(projectId);
      setSseProjectId(null);
      setIndexingState({
        status: "failed",
        progress: 0,
        error: err instanceof Error ? err.message : "Failed to start indexing",
      });
      toast.error(
        err instanceof Error ? err.message : "Could not start indexing",
      );
    }
  };

  const cancelIndexing = async () => {
    if (!projectId) return;
    try {
      const res = await fetch(
        `/api/embeddings?projectId=${encodeURIComponent(projectId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to cancel");
      invalidateEmbeddingStatus(projectId);
      setSseProjectId(null);
      setIndexingState({ status: "pending", progress: 0 });
      toast.success("Indexing cancelled");
    } catch (err) {
      logger.error("Failed to cancel indexing", err);
      toast.error("Could not cancel indexing");
    }
  };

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

  // Detect first token arrival
  useEffect(() => {
    if (
      isLoading &&
      lastMsg?.role === "assistant" &&
      getMessageText(lastMsg).length > 0 &&
      !hasFirstTokenRef.current
    ) {
      hasFirstTokenRef.current = true;
      setHasFirstToken(true);
    }
  }, [isLoading, lastMsg]);

  const reload = () => {
    hasFirstTokenRef.current = false;
    setHasFirstToken(false);
    pendingSourcesRef.current = [];
    setLiveSources([]);
    setRetrievalPhase("searching");
    setChatError(null);
    void regenerate();
  };

  const isLoadingRef = useRef(isLoading);
  const stopRef = useRef(stop);
  const sendMessageRef = useRef(sendMessage);
  useEffect(() => {
    isLoadingRef.current = isLoading;
    stopRef.current = stop;
    sendMessageRef.current = sendMessage;
  }, [isLoading, stop, sendMessage]);

  const sendPrompt = useCallback(async (text: string) => {
    const prompt = text.trim();
    if (!prompt) return;
    if (isLoadingRef.current && stopRef.current) {
      await stopRef.current();
    }
    hasFirstTokenRef.current = false;
    setHasFirstToken(false);
    pendingSourcesRef.current = [];
    setLiveSources([]);
    setRetrievalPhase("searching");
    setChatError(null);
    isNearBottomRef.current = true;
    void sendMessageRef.current({ text: prompt });
  }, []);

  const handleComposerSubmit = useCallback(
    (text: string) => {
      void sendPrompt(text);
    },
    [sendPrompt],
  );

  // Auto-send once when arriving from `/chat` composer handoff via sessionStorage.
  // Consumed synchronously and ref-guarded so refresh / StrictMode never double-bills.
  useEffect(() => {
    if (pendingPromptSentRef.current || initialMessages.length > 0) return;
    const pending = consumePendingChatPrompt(chatId);
    if (!pending) return;
    pendingPromptSentRef.current = true;
    hasFirstTokenRef.current = false;
    setHasFirstToken(false);
    pendingSourcesRef.current = [];
    setLiveSources([]);
    setRetrievalPhase("searching");
    setChatError(null);
    isNearBottomRef.current = true;
    void sendMessage({ text: pending });
  }, [chatId, initialMessages.length, sendMessage]);

  const loadEarlierMessages = async () => {
    if (!oldestCursor || loadingOlder || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    // Keep the user anchored at the top instead of letting the auto-scroll
    // effect snap back to the latest message after prepending.
    isNearBottomRef.current = false;
    const el = scrollRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;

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
          el.scrollTop = el.scrollHeight - prevScrollHeight;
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
    el.scrollTo({ top: el.scrollHeight, behavior });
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
  const isStreaming =
    isLoading && lastMsg?.role === "assistant" && hasFirstToken;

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
    <div className="bg-background flex h-dvh overflow-hidden dark:bg-[#0f0f12]">
      {/* Desktop collapsible conversation history rail */}
      {sidebarOpen && (
        <aside
          aria-label="Chat history sidebar"
          className="border-border bg-card/40 hidden w-72 shrink-0 flex-col border-r p-3 lg:flex dark:border-white/[0.07] dark:bg-[#15151a]/80"
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <span className="text-foreground text-xs font-semibold tracking-wider uppercase dark:text-zinc-300">
              Conversations
            </span>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-7 gap-1 rounded-lg px-2 text-xs dark:border-white/[0.08] dark:bg-[#1e1e24]"
            >
              <Link href="/chat">
                <Plus className="h-3 w-3" />
                New
              </Link>
            </Button>
          </div>
          <ChatHistoryList
            activeChatId={chatId}
            projects={historyProjects}
            compact
            onActiveRenamed={setDisplayTitle}
            className="min-h-0 flex-1"
          />
        </aside>
      )}

      {/* Mobile history slide-over drawer */}
      <DialogPrimitive.Root
        open={mobileHistoryOpen}
        onOpenChange={setMobileHistoryOpen}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="bg-background/75 fixed inset-0 z-50 backdrop-blur-xs lg:hidden" />
          <DialogPrimitive.Content className="border-border bg-card fixed inset-y-0 right-0 z-50 flex w-[85vw] max-w-sm flex-col border-l p-4 shadow-2xl outline-none lg:hidden dark:border-white/[0.08] dark:bg-[#15151a]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <DialogPrimitive.Title className="text-foreground text-sm font-semibold">
                Conversation History
              </DialogPrimitive.Title>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-7 gap-1 rounded-lg px-2 text-xs dark:border-white/[0.08] dark:bg-[#1e1e24]"
                onClick={() => setMobileHistoryOpen(false)}
              >
                <Link href="/chat">
                  <Plus className="h-3 w-3" />
                  New Chat
                </Link>
              </Button>
            </div>
            <ChatHistoryList
              activeChatId={chatId}
              projects={historyProjects}
              compact
              onNavigate={() => setMobileHistoryOpen(false)}
              onActiveRenamed={setDisplayTitle}
              className="min-h-0 flex-1"
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Main chat column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky header */}
        <header className="border-border bg-card/70 flex shrink-0 items-center gap-2 border-b px-3 py-2.5 pl-14 backdrop-blur-xs sm:px-4 md:pl-4 dark:border-white/[0.07] dark:bg-[#0f0f12]/90">
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              sidebarOpen ? "Collapse history sidebar" : "Expand history sidebar"
            }
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="hidden h-8 w-8 shrink-0 cursor-pointer lg:inline-flex"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Back to chats"
            onClick={() => router.push("/chat")}
            className="h-8 w-8 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div
              className={
                type === "project"
                  ? "bg-primary/10 text-primary hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:flex"
                  : "bg-muted text-muted-foreground hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:flex"
              }
            >
              {type === "project" ? (
                <FolderGit2 className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-foreground truncate text-sm font-semibold">
                  {displayTitle}
                </h1>
                {type === "project" && indexingState?.status === "completed" && (
                  <Badge
                    variant="outline"
                    className="hidden border-emerald-500/30 bg-emerald-500/10 text-[10px] font-medium text-emerald-700 sm:inline-flex dark:text-emerald-400"
                  >
                    Indexed
                  </Badge>
                )}
                {type === "project" && indexingState?.status === "partial" && (
                  <Badge
                    variant="outline"
                    className="hidden border-amber-500/30 bg-amber-500/10 text-[10px] font-medium text-amber-700 sm:inline-flex dark:text-amber-300"
                  >
                    Partial index
                  </Badge>
                )}
              </div>
              {projectName && projectId && (
                <div className="text-muted-foreground flex items-center gap-2 truncate text-[11px]">
                  <Link
                    href={`/dashboard/user-project/${projectId}`}
                    className="hover:text-foreground truncate font-mono transition-colors"
                  >
                    {projectName}
                  </Link>
                  <span aria-hidden="true">·</span>
                  <Link
                    href={`/code-viewer/${projectId}`}
                    className="hover:text-foreground inline-flex shrink-0 items-center gap-1 transition-colors"
                  >
                    <Code2 className="h-3 w-3" />
                    Code
                  </Link>
                </div>
              )}
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Open conversation history"
            onClick={() => setMobileHistoryOpen(true)}
            className="h-8 w-8 shrink-0 cursor-pointer lg:hidden"
          >
            <History className="h-4 w-4" />
          </Button>

          <ChatActionsMenu
            chatId={chatId}
            title={displayTitle}
            variant="header"
            messages={exportMessages}
            projectName={projectName}
            isActive
            onRenamed={setDisplayTitle}
          />
        </header>

        {/* Live indexing banner when project is pending/processing/partial/failed */}
        {showIndexingBanner && indexingState && (
          <div className="border-border bg-muted/20 shrink-0 border-b px-4 py-2">
            <div className="mx-auto max-w-3xl">
              <IndexingStatusBanner
                projectName={projectName}
                state={indexingState}
                onGenerate={() => void startIndexing()}
                onCancel={() => void cancelIndexing()}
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
              <div className="flex h-full items-center justify-center p-6">
                <div className="max-w-lg space-y-6 text-center">
                  <div className="bg-primary/10 text-primary mx-auto flex h-12 w-12 items-center justify-center rounded-2xl">
                    {type === "project" ? (
                      <FolderGit2 className="h-6 w-6" />
                    ) : (
                      <Sparkles className="h-6 w-6" />
                    )}
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-foreground text-xl font-semibold tracking-tight">
                      {type === "project"
                        ? `Ask about ${projectName ?? "your project"}`
                        : "Start a conversation"}
                    </h2>
                    <p className="text-muted-foreground text-sm leading-relaxed">
                      {type === "project"
                        ? "Explore architecture, trace execution paths, debug issues, or refactor code with grounded file citations."
                        : "Ask any software engineering question — algorithms, system design, debugging, or architecture."}
                    </p>
                  </div>
                  <div className="grid gap-2 text-left sm:grid-cols-2">
                    {starterChips.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendPrompt(prompt)}
                        className="border-border bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground cursor-pointer rounded-xl border p-3 text-xs leading-relaxed transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl pb-6">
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
                      isStreaming={
                        isLiveAssistantMsg &&
                        (isStreaming || getMessageText(m).length === 0)
                      }
                    />
                  );
                })}

                {isRetrieving && <RetrievalSkeleton phase={retrievalPhase} />}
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
            onRetry={reload}
            onDismiss={() => setChatError(null)}
          />
        )}

        {/* Composer */}
        <footer className="border-border bg-background/95 shrink-0 border-t px-4 py-3 backdrop-blur-xs dark:border-white/[0.07] dark:bg-[#0f0f12]/95">
          <div className="mx-auto max-w-3xl">
            <ChatComposer
              initialValue={initialComposerValue}
              onSubmit={handleComposerSubmit}
              onStop={stop}
              isLoading={isLoading}
              placeholder={
                type === "project"
                  ? `Ask about ${projectName ?? "the codebase"}...`
                  : "Ask anything..."
              }
            />
            <p className="text-muted-foreground/70 mt-1.5 text-center text-[11px]">
              AI can make mistakes. Verify critical code and citations before
              shipping.
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
