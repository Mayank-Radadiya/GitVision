"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderGit2,
  Sparkles,
  Loader2,
  Plus,
  MessageSquareText,
  ArrowRight,
  GitBranch,
  SearchCode,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/src/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/src/shared/components/ui/select";
import {
  isTerminalStatus,
  type IndexingProgressEvent,
} from "@/src/lib/embedding-progress";
import { trpc } from "@/src/lib/trpc/client";
import { logger } from "@/src/lib/logger";
import {
  IndexingStatusBanner,
  type IndexingStateInfo,
} from "./indexing-status-banner";
import { ChatHistoryList, type HistoryChatItem } from "./chat-history-list";

interface Project {
  id: string;
  name: string;
  embeddingStatus: string | null;
}

interface ChatLandingProps {
  projects: Project[];
  chats: HistoryChatItem[];
  nextCursor?: string | null;
  nextCursorId?: string | null;
}

function StatusDot({ status }: { status: string | null }) {
  const colors: Record<string, string> = {
    completed: "bg-emerald-500",
    partial: "bg-amber-500",
    processing: "bg-primary animate-pulse",
    failed: "bg-destructive",
  };
  return (
    <span
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${colors[status ?? ""] ?? "bg-muted-foreground/40"}`}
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
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [embeddingStates, setEmbeddingStates] = useState<
    Record<string, IndexingStateInfo>
  >({});
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);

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

  // Verify live embedding status when a project is selected (also repairs
  // stale "completed" rows backed by zero embeddings on the server).
  useEffect(() => {
    if (!selectedProject) return;
    let cancelled = false;

    const verifyStatus = async () => {
      try {
        const res = await fetch(`/api/embeddings?projectId=${selectedProject}`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;

        setEmbeddingStates((prev) => ({
          ...prev,
          [selectedProject]: {
            status: data.status,
            progress: data.progress ?? 0,
            error: data.error,
            indexedFileCount: data.indexedFileCount ?? 0,
            totalFileCount: data.totalFileCount ?? 0,
          },
        }));

        if (data.status === "processing") {
          setGeneratingFor(selectedProject);
        }
      } catch {
        // Ignore transient status verification failures
      }
    };

    void verifyStatus();
    return () => {
      cancelled = true;
    };
  }, [selectedProject]);

  // Live SSE indexing progress stream
  useEffect(() => {
    if (!generatingFor) return;
    const projectId = generatingFor;

    const readSnapshot = async () => {
      try {
        const res = await fetch(`/api/embeddings?projectId=${projectId}`);
        if (!res.ok) return;
        const data = await res.json();

        setEmbeddingStates((prev) => ({
          ...prev,
          [projectId]: {
            status: data.status,
            progress: data.progress ?? 0,
            error: data.error,
            indexedFileCount: data.indexedFileCount ?? 0,
            totalFileCount: data.totalFileCount ?? 0,
          },
        }));
      } catch {
        // Snapshot fallback is best-effort
      }
    };

    const source = new EventSource(
      `/api/embeddings/progress?projectId=${projectId}`,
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
        source.close();
        setGeneratingFor(null);
      }
    };

    source.onerror = () => {
      source.close();
      void readSnapshot();
    };

    return () => source.close();
  }, [generatingFor]);

  const startEmbeddingGeneration = async (projectId: string) => {
    setGeneratingFor(projectId);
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
      const res = await fetch(`/api/embeddings?projectId=${projectId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("Failed to cancel indexing");
      }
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

  const createChatMutation = trpc.chat.create.useMutation({
    onSuccess: (data) => {
      void utils.chat.getAll.invalidate();
      router.push(`/chat/${data.id}`);
    },
    onError: (err) => {
      toast.error(err.message || "Could not start conversation");
    },
  });

  const createChat = (type: "general" | "project") => {
    createChatMutation.mutate({
      type,
      ...(type === "project" && selectedProject
        ? { projectId: selectedProject }
        : {}),
    });
  };

  return (
    <div className="bg-background min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
      {/* Main launcher pane */}
      <div className="flex flex-col overflow-y-auto px-4 pt-16 pb-10 sm:px-8 md:pt-10 lg:justify-center lg:px-12">
        <div className="mx-auto w-full max-w-2xl space-y-8">
          {/* Header */}
          <div className="space-y-3">
            <div className="border-border bg-muted/40 text-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
              <SearchCode className="text-primary h-3.5 w-3.5" />
              Project-aware AI workspace
            </div>
            <h1 className="text-foreground text-3xl font-semibold tracking-tight sm:text-4xl">
              Chat with your codebase
            </h1>
            <p className="text-muted-foreground max-w-xl text-sm leading-relaxed sm:text-base">
              Ask questions grounded directly in indexed repository source code
              with clickable file citations, or start a general engineering
              conversation.
            </p>
          </div>

          {/* Primary mode cards */}
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Codebase Chat Card */}
            <div className="border-border bg-card flex flex-col justify-between gap-5 rounded-2xl border p-5 shadow-xs sm:col-span-2">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="bg-primary/10 text-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                      <FolderGit2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-foreground text-base font-semibold">
                        Codebase Chat
                      </h2>
                      <p className="text-muted-foreground text-xs">
                        Hybrid vector + keyword retrieval with file citations
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/create-project"
                    className="text-muted-foreground hover:text-foreground hidden shrink-0 items-center gap-1 text-xs font-medium transition-colors sm:inline-flex"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add repo
                  </Link>
                </div>

                {projects.length === 0 ? (
                  <div className="border-border bg-muted/30 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center">
                    <div className="space-y-0.5">
                      <p className="text-foreground text-sm font-medium">
                        No repositories imported yet
                      </p>
                      <p className="text-muted-foreground text-xs">
                        Connect a GitHub repository to index its source code and
                        ask grounded questions.
                      </p>
                    </div>
                    <Button asChild size="sm" className="shrink-0 gap-1.5">
                      <Link href="/create-project">
                        <GitBranch className="h-3.5 w-3.5" />
                        Add Repository
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <>
                    <Select
                      value={selectedProject}
                      onValueChange={setSelectedProject}
                    >
                      <SelectTrigger
                        aria-label="Select project for codebase chat"
                        className="border-border bg-background h-11 w-full rounded-xl text-sm"
                      >
                        <SelectValue placeholder="Select a project for codebase chat..." />
                      </SelectTrigger>
                      <SelectContent>
                        {projects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            <div className="flex items-center gap-2.5">
                              <StatusDot
                                status={getProjectState(project.id).status}
                              />
                              <span className="truncate">{project.name}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {selectedProject && currentState && (
                      <IndexingStatusBanner
                        projectName={selectedProjectData?.name}
                        state={currentState}
                        onGenerate={() =>
                          void startEmbeddingGeneration(selectedProject)
                        }
                        onCancel={() =>
                          void cancelEmbeddingGeneration(selectedProject)
                        }
                      />
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  onClick={() => createChat("project")}
                  disabled={
                    createChatMutation.isPending ||
                    !selectedProject ||
                    !isEmbeddingReady
                  }
                  className="h-11 flex-1 cursor-pointer gap-2 text-sm font-medium"
                >
                  {createChatMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FolderGit2 className="h-4 w-4" />
                  )}
                  Codebase Chat
                  <ArrowRight className="ml-0.5 h-3.5 w-3.5" />
                </Button>
                <Button
                  onClick={() => createChat("general")}
                  disabled={createChatMutation.isPending}
                  variant="outline"
                  className="h-11 flex-1 cursor-pointer gap-2 text-sm font-medium"
                >
                  {createChatMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  General Chat
                </Button>
              </div>
            </div>
          </div>

          {/* Quick capability hints */}
          <div className="text-muted-foreground grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="border-border/70 bg-muted/20 rounded-xl border p-3">
              <p className="text-foreground font-medium">Deep citations</p>
              <p className="mt-0.5 leading-relaxed">
                Jump straight from any cited source badge into the code viewer.
              </p>
            </div>
            <div className="border-border/70 bg-muted/20 rounded-xl border p-3">
              <p className="text-foreground font-medium">Follow-up aware</p>
              <p className="mt-0.5 leading-relaxed">
                Queries rewrite with prior conversation context for continuity.
              </p>
            </div>
            <div className="border-border/70 bg-muted/20 rounded-xl border p-3">
              <p className="text-foreground font-medium">Full history</p>
              <p className="mt-0.5 leading-relaxed">
                Search, filter, rename, export Markdown, or resume any thread.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated conversation history pane */}
      <aside
        aria-label="Conversation history"
        className="border-border bg-card/50 flex min-h-[420px] flex-col border-t p-4 lg:h-dvh lg:min-h-0 lg:border-t-0 lg:border-l lg:p-5"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareText className="text-muted-foreground h-4 w-4" />
            <h2 className="text-foreground text-sm font-semibold">History</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => createChat("general")}
            disabled={createChatMutation.isPending}
            className="h-7 cursor-pointer gap-1 px-2 text-xs"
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
