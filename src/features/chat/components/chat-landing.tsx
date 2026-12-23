"use client";

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUp,
  FolderGit2,
  GitBranch,
  History,
  Link2,
  Loader2,
  MessageSquareText,
  Plus,
  Sparkles,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/src/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/src/shared/components/ui/select";
import {
  isTerminalStatus,
  type IndexingProgressEvent,
} from "@/src/lib/embedding-progress";
import { trpc } from "@/src/lib/trpc/client";
import { logger } from "@/src/lib/logger";
import { cn } from "@/shared/lib/utils";
import { MAX_CHAT_MESSAGE_CHARS } from "@/src/lib/validation/schemas";
import {
  IndexingStatusBanner,
  type IndexingStateInfo,
} from "./indexing-status-banner";
import { ChatHistoryList, type HistoryChatItem } from "./chat-history-list";
import {
  fetchEmbeddingStatus,
  invalidateEmbeddingStatus,
} from "../lib/embedding-cache";
import {
  readLastProjectId,
  stashPendingChatPrompt,
  writeLastProjectId,
} from "../lib/pending-prompt";

interface Project {
  id: string;
  name: string;
  embeddingStatus: string | null;
  totalFiles?: number;
}

interface ChatLandingProps {
  projects: Project[];
  chats: HistoryChatItem[];
  nextCursor?: string | null;
  nextCursorId?: string | null;
}

const CODEBASE_STARTER_PROMPTS = [
  "Summarize this repository's architecture and entry points",
  "Trace how authentication and authorization are enforced",
  "Where are API routes and data loaders defined?",
  "Find potential bugs, edge cases, or performance bottlenecks",
];

const GENERAL_STARTER_PROMPTS = [
  "Compare PostgreSQL B-tree vs GIN trigram indexes",
  "Explain React Server Components and streaming Suspense",
  "Design a race-safe cursor pagination API",
  "How should I structure retries and timeouts for LLM streams?",
];

function StatusDot({ status }: { status: string | null }) {
  const colors: Record<string, string> = {
    completed: "bg-emerald-500",
    partial: "bg-amber-500",
    processing: "bg-blue-500 animate-pulse",
    failed: "bg-destructive",
  };
  return (
    <span
      className={cn(
        "inline-block h-2 w-2 shrink-0 rounded-full",
        colors[status ?? ""] ?? "bg-muted-foreground/40",
      )}
      aria-hidden="true"
    />
  );
}

export function ChatLanding({
  projects,
  chats,
  nextCursor = null,
  nextCursorId = null,
}: ChatLandingProps) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const shouldReduceMotion = useReducedMotion();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [mode, setMode] = useState<"project" | "general">(() =>
    projects.length > 0 ? "project" : "general",
  );
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [draft, setDraft] = useState("");
  const [inlineCue, setInlineCue] = useState<string | null>(null);
  const [embeddingStates, setEmbeddingStates] = useState<
    Record<string, IndexingStateInfo>
  >({});
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);

  // Restore last selected repository from localStorage once after mount
  // (verifying it still exists in the user's loaded project list; clearing
  // stale IDs so deleted repos never linger).
  const restoredProjectRef = useRef(false);
  useEffect(() => {
    if (restoredProjectRef.current || projects.length === 0) return;
    restoredProjectRef.current = true;
    const saved = readLastProjectId();
    if (!saved) return;
    if (projects.some((p) => p.id === saved)) {
      setSelectedProject(saved);
    } else {
      writeLastProjectId("");
    }
  }, [projects]);

  const handleSelectProject = useCallback((projectId: string) => {
    setSelectedProject(projectId);
    setInlineCue(null);
    writeLastProjectId(projectId);
  }, []);

  // Auto-size composer textarea smoothly up to 180px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const getProjectState = useCallback(
    (projectId: string): IndexingStateInfo => {
      if (embeddingStates[projectId]) return embeddingStates[projectId];
      const project = projects.find((p) => p.id === projectId);
      return {
        status: project?.embeddingStatus ?? "pending",
        progress: 0,
      };
    },
    [embeddingStates, projects],
  );

  const selectedProjectData = projects.find((p) => p.id === selectedProject);
  const currentState = selectedProject
    ? getProjectState(selectedProject)
    : null;
  const currentStatus = currentState?.status ?? null;
  const isEmbeddingReady =
    currentStatus === "completed" || currentStatus === "partial";

  // Verify live embedding status when a project is selected (cached + abortable).
  useEffect(() => {
    if (!selectedProject) return;
    const controller = new AbortController();

    const verifyStatus = async () => {
      try {
        const data = await fetchEmbeddingStatus(selectedProject, {
          signal: controller.signal,
        });
        if (!data || controller.signal.aborted) return;

        setEmbeddingStates((prev) => ({
          ...prev,
          [selectedProject]: {
            status: data.status,
            progress: data.progress,
            error: data.error,
            indexedFileCount: data.indexedFileCount,
            totalFileCount: data.totalFileCount,
          },
        }));

        if (data.status === "processing") {
          setGeneratingFor(selectedProject);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    };

    void verifyStatus();
    return () => controller.abort();
  }, [selectedProject]);

  // Live SSE indexing progress stream with terminal-status snapshot fallback
  useEffect(() => {
    if (!generatingFor) return;
    const projectId = generatingFor;
    const controller = new AbortController();

    const readSnapshot = async () => {
      try {
        invalidateEmbeddingStatus(projectId);
        const data = await fetchEmbeddingStatus(projectId, {
          signal: controller.signal,
          skipCache: true,
        });
        if (!data || controller.signal.aborted) return;

        setEmbeddingStates((prev) => ({
          ...prev,
          [projectId]: {
            status: data.status,
            progress: data.progress,
            error: data.error,
            indexedFileCount: data.indexedFileCount,
            totalFileCount: data.totalFileCount,
          },
        }));

        if (isTerminalStatus(data.status)) {
          setGeneratingFor(null);
        }
      } catch {
        // Snapshot fallback is best-effort
      }
    };

    const source = new EventSource(
      `/api/embeddings/progress?projectId=${encodeURIComponent(projectId)}`,
    );

    source.onmessage = (message) => {
      let event: IndexingProgressEvent;
      try {
        event = JSON.parse(message.data) as IndexingProgressEvent;
      } catch {
        return;
      }

      setEmbeddingStates((prev) => ({
        ...prev,
        [projectId]: {
          status: event.status,
          progress: event.percentage ?? 0,
          error: event.error,
          indexedFileCount: event.indexedFileCount ?? 0,
          totalFileCount: event.totalFileCount ?? 0,
        },
      }));

      if (isTerminalStatus(event.status)) {
        invalidateEmbeddingStatus(projectId);
        source.close();
        setGeneratingFor(null);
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
  }, [generatingFor]);

  const startEmbeddingGeneration = async (projectId: string) => {
    invalidateEmbeddingStatus(projectId);
    setGeneratingFor(projectId);
    setInlineCue(null);
    setEmbeddingStates((prev) => ({
      ...prev,
      [projectId]: { status: "processing", progress: 0 },
    }));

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
    } catch (error) {
      invalidateEmbeddingStatus(projectId);
      setEmbeddingStates((prev) => ({
        ...prev,
        [projectId]: {
          status: "failed",
          progress: 0,
          error: error instanceof Error ? error.message : "Unknown error",
        },
      }));
      setGeneratingFor(null);
      toast.error(
        error instanceof Error ? error.message : "Could not start indexing",
      );
    }
  };

  const cancelEmbeddingGeneration = async (projectId: string) => {
    try {
      const res = await fetch(
        `/api/embeddings?projectId=${encodeURIComponent(projectId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        throw new Error("Failed to cancel indexing");
      }
      invalidateEmbeddingStatus(projectId);
      setEmbeddingStates((prev) => ({
        ...prev,
        [projectId]: { status: "pending", progress: 0 },
      }));
      setGeneratingFor(null);
      toast.success("Indexing cancelled");
    } catch (error) {
      logger.error("Failed to cancel embedding generation", error);
      toast.error("Could not cancel indexing");
    }
  };

  const pendingPromptRef = useRef<string | null>(null);

  const createChatMutation = trpc.chat.create.useMutation({
    onSuccess: (data) => {
      const prompt = pendingPromptRef.current;
      pendingPromptRef.current = null;
      let targetUrl = `/chat/${data.id}`;
      if (prompt) {
        const stashed = stashPendingChatPrompt(data.id, prompt);
        // Fall back to `?q=` pre-fill if sessionStorage is unavailable/full
        // so the user's message is never silently dropped.
        if (!stashed) {
          targetUrl = `/chat/${data.id}?q=${encodeURIComponent(prompt.slice(0, 4000))}`;
        }
      }
      void utils.chat.getAll.invalidate();
      router.push(targetUrl);
    },
    onError: (err) => {
      pendingPromptRef.current = null;
      toast.error(err.message || "Could not start conversation");
    },
  });

  const createChat = (
    type: "general" | "project",
    options?: { initialPrompt?: string },
  ) => {
    if (createChatMutation.isPending) return;
    pendingPromptRef.current = options?.initialPrompt?.trim() || null;
    createChatMutation.mutate({
      type,
      ...(type === "project" && selectedProject
        ? { projectId: selectedProject }
        : {}),
    });
  };

  const handleSubmit = (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text) return;

    if (text.length > MAX_CHAT_MESSAGE_CHARS) {
      setInlineCue(
        `Message exceeds the ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} character limit.`,
      );
      return;
    }

    if (mode === "project") {
      if (projects.length === 0) {
        setInlineCue(
          "Add a repository first or switch to General mode to chat right away.",
        );
        return;
      }
      if (!selectedProject) {
        setInlineCue(
          "Select a repository above to ground your answer, or switch to General mode.",
        );
        return;
      }
      if (!isEmbeddingReady) {
        setInlineCue(
          `Wait for ${selectedProjectData?.name ?? "this repository"} to finish indexing before asking codebase questions.`,
        );
        return;
      }
    }

    setInlineCue(null);
    createChat(mode, { initialPrompt: text });
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleStarterClick = (prompt: string) => {
    setDraft(prompt);
    setInlineCue(null);
    if (mode === "general" || (mode === "project" && selectedProject && isEmbeddingReady)) {
      handleSubmit(prompt);
    } else {
      textareaRef.current?.focus();
    }
  };

  const starterPrompts =
    mode === "project" ? CODEBASE_STARTER_PROMPTS : GENERAL_STARTER_PROMPTS;
  const overLimit = draft.length > MAX_CHAT_MESSAGE_CHARS;

  return (
    <div className="bg-background min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_384px] dark:bg-[#0f0f12]">
      {/* Center composer-first workspace */}
      <main className="flex min-w-0 flex-col overflow-y-auto px-4 pt-16 pb-10 sm:px-8 md:pt-10 lg:justify-center lg:px-10">
        <div className="mx-auto w-full max-w-2xl space-y-5">
          {/* Crisp header */}
          <div className="space-y-1.5 text-center">
            <h1 className="text-foreground text-2xl font-semibold tracking-tight sm:text-3xl">
              Ask your codebase
            </h1>
            <p className="text-muted-foreground mx-auto max-w-lg text-sm dark:text-zinc-400">
              Grounded answers with clickable file citations, or fast general
              engineering chat.
            </p>
          </div>

          {/* Mode switcher + compact project selector bar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Chat mode"
              className="border-border bg-muted/60 inline-flex w-fit items-center rounded-xl border p-1 dark:border-white/[0.07] dark:bg-[#15151a]"
            >
              {(
                [
                  { id: "project", label: "Codebase", icon: FolderGit2 },
                  { id: "general", label: "General", icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMode(tab.id);
                      setInlineCue(null);
                    }}
                    className={cn(
                      "relative inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none",
                      active
                        ? "text-foreground dark:text-zinc-100"
                        : "text-muted-foreground hover:text-foreground dark:text-zinc-400 dark:hover:text-zinc-200",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="chat-mode-pill"
                        transition={
                          shouldReduceMotion
                            ? { duration: 0 }
                            : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
                        }
                        aria-hidden="true"
                        className="bg-background absolute inset-0 rounded-lg border border-black/[0.06] shadow-2xs dark:border-blue-400/25 dark:bg-blue-500/15"
                      />
                    )}
                    <Icon
                      className={cn(
                        "relative z-10 h-3.5 w-3.5",
                        active && "text-blue-500 dark:text-blue-400",
                      )}
                    />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {mode === "project" && (
              <div className="min-w-0 flex-1 sm:max-w-[290px]">
                {projects.length === 0 ? (
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="h-9 w-full justify-center gap-1.5 rounded-xl text-xs dark:border-white/[0.08] dark:bg-[#15151a]"
                  >
                    <Link href="/create-project">
                      <GitBranch className="h-3.5 w-3.5" />
                      Add Repository
                    </Link>
                  </Button>
                ) : (
                  <Select
                    value={selectedProject}
                    onValueChange={handleSelectProject}
                  >
                    <SelectTrigger
                      aria-label="Select project for codebase chat"
                      className="border-border bg-card h-9 w-full rounded-xl text-xs transition-colors sm:text-sm dark:border-white/[0.08] dark:bg-[#15151a] dark:hover:bg-[#1e1e24]"
                    >
                      <SelectValue placeholder="Select a repository..." />
                    </SelectTrigger>
                    <SelectContent className="dark:border-white/[0.08] dark:bg-[#15151a]">
                      {projects.map((project) => {
                        const status = getProjectState(project.id).status;
                        return (
                          <SelectItem key={project.id} value={project.id}>
                            <div className="flex w-full min-w-0 items-center gap-2">
                              <StatusDot status={status} />
                              <span className="truncate font-mono text-xs">
                                {project.name}
                              </span>
                            </div>
                          </SelectItem>
                        );
                      })}
                      <SelectSeparator className="dark:bg-white/[0.07]" />
                      <div className="p-1">
                        <Link
                          href="/create-project"
                          className="text-muted-foreground hover:bg-muted hover:text-foreground flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium transition-colors dark:hover:bg-[#1e1e24]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add repo
                        </Link>
                      </div>
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
          </div>

          {/* Indexing status panel for the selected repository */}
          {mode === "project" && selectedProject && currentState && (
            <IndexingStatusBanner
              projectName={selectedProjectData?.name}
              state={currentState}
              compact
              onGenerate={() => void startEmbeddingGeneration(selectedProject)}
              onCancel={() => void cancelEmbeddingGeneration(selectedProject)}
            />
          )}

          {/* Composer card (always visible on arrival) */}
          <div
            className={cn(
              "border-border bg-card rounded-2xl border shadow-xs transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-blue-500/50 focus-within:ring-2 focus-within:ring-blue-500/12 dark:border-white/[0.08] dark:bg-[#15151a] dark:focus-within:border-blue-400/45 dark:focus-within:ring-blue-500/15",
              overLimit &&
                "border-destructive focus-within:border-destructive focus-within:ring-destructive/15",
            )}
          >
            <div className="p-3 pb-2">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (inlineCue) setInlineCue(null);
                }}
                onKeyDown={handleComposerKeyDown}
                rows={3}
                disabled={createChatMutation.isPending}
                aria-label="Message input"
                placeholder={
                  mode === "project"
                    ? selectedProjectData
                      ? `Ask about ${selectedProjectData.name}...`
                      : "Ask a question about your repository..."
                    : "Ask any engineering question..."
                }
                className="placeholder:text-muted-foreground/70 max-h-45 min-h-[76px] w-full resize-none bg-transparent px-1 py-1 text-sm leading-relaxed outline-none disabled:opacity-60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="border-border/60 flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 dark:border-white/[0.06]">
              <div className="text-muted-foreground flex items-center gap-2 text-[11px] dark:text-zinc-500">
                <span className="hidden sm:inline">
                  <kbd className="bg-muted rounded px-1 py-0.5 font-mono text-[10px] dark:bg-[#1e1e24] dark:text-zinc-400">
                    Enter
                  </kbd>{" "}
                  send ·{" "}
                  <kbd className="bg-muted rounded px-1 py-0.5 font-mono text-[10px] dark:bg-[#1e1e24] dark:text-zinc-400">
                    Shift+Enter
                  </kbd>{" "}
                  newline
                </span>
                {draft.length > MAX_CHAT_MESSAGE_CHARS * 0.75 && (
                  <span
                    className={cn(
                      "font-mono tabular-nums",
                      overLimit && "text-destructive font-medium",
                    )}
                  >
                    {draft.length.toLocaleString()} /{" "}
                    {MAX_CHAT_MESSAGE_CHARS.toLocaleString()}
                  </span>
                )}
              </div>

              <div className="ml-auto flex items-center gap-2">
                {mode === "project" && selectedProject && isEmbeddingReady && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => createChat("project")}
                    disabled={createChatMutation.isPending}
                    className="text-muted-foreground hover:text-foreground h-8 cursor-pointer gap-1 rounded-lg px-2.5 text-xs dark:hover:bg-[#1e1e24]"
                  >
                    <span>Codebase Chat</span>
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                )}

                <Button
                  type="button"
                  size="icon"
                  aria-label="Send message"
                  onClick={() => handleSubmit()}
                  disabled={
                    createChatMutation.isPending ||
                    !draft.trim() ||
                    overLimit
                  }
                  className={cn(
                    "h-8 w-8 shrink-0 cursor-pointer rounded-xl transition-colors duration-150 ease-out",
                    draft.trim() && !overLimit
                      ? "bg-blue-600 text-white hover:bg-blue-500"
                      : "bg-muted text-muted-foreground dark:bg-[#1e1e24] dark:text-zinc-500",
                  )}
                >
                  {createChatMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </div>

          {inlineCue && (
            <p
              role="status"
              className="px-1 text-center text-xs text-amber-600 dark:text-amber-400"
            >
              {inlineCue}
            </p>
          )}

          {/* Starter prompt chips */}
          <div className="flex flex-wrap justify-center gap-2">
            {starterPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={createChatMutation.isPending}
                onClick={() => handleStarterClick(prompt)}
                className="border-border bg-card/60 text-muted-foreground hover:border-blue-500/35 hover:text-foreground cursor-pointer rounded-full border px-3 py-1.5 text-xs transition-colors duration-150 ease-out disabled:opacity-50 dark:border-white/[0.07] dark:bg-[#15151a] dark:text-zinc-400 dark:hover:border-blue-400/30 dark:hover:bg-[#1e1e24] dark:hover:text-zinc-200"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Single understated inline capability strip */}
          <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-[11px] dark:text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <Link2 className="h-3 w-3 text-blue-500/80 dark:text-blue-400/80" />
              Deep citations
            </span>
            <span aria-hidden="true" className="opacity-40">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-blue-500/80 dark:text-blue-400/80" />
              Follow-up aware
            </span>
            <span aria-hidden="true" className="opacity-40">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <History className="h-3 w-3 text-blue-500/80 dark:text-blue-400/80" />
              Full history &amp; export
            </span>
          </div>
        </div>
      </main>

      {/* Dedicated sticky conversation history rail */}
      <aside
        aria-label="Conversation history"
        className="border-border bg-card/50 flex min-h-[420px] flex-col border-t p-4 lg:h-dvh lg:min-h-0 lg:border-t-0 lg:border-l dark:border-white/[0.07] dark:bg-[#15151a]/80"
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareText className="text-muted-foreground h-4 w-4" />
            <h2 className="text-foreground text-sm font-semibold">History</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => createChat("general")}
            disabled={createChatMutation.isPending}
            className="h-7 cursor-pointer gap-1 rounded-lg px-2 text-xs dark:hover:bg-[#1e1e24]"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </div>

        <ChatHistoryList
          initialChats={chats}
          initialNextCursor={nextCursor}
          initialNextCursorId={nextCursorId}
          projects={projects.map((p) => ({ id: p.id, name: p.name }))}
          className="min-h-0 flex-1"
        />
      </aside>
    </div>
  );
}
