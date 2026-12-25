"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderGit2, GitBranch, Plus, MessagesSquare } from "lucide-react";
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
import { trpc } from "@/src/lib/trpc/client";
import { MAX_CHAT_MESSAGE_CHARS } from "@/src/lib/validation/schemas";
import { cn } from "@/shared/lib/utils";
import { useChatIndex } from "../lib/use-chat-index";
import {
  readLastProjectId,
  stashPendingChatPrompt,
  writeLastProjectId,
} from "../lib/pending-prompt";
import { IndexingStatusBanner } from "./indexing-status-banner";
import type { HistoryChatItem } from "./chat-history-list";
import { ChatWorkspace } from "./chat-workspace";
import { ChatBranches } from "./chat-branches";
import { ChatIntro } from "./chat-identity";
import { ChatInput } from "./chat-input";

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
  "Where does this application start?",
  "Trace a request from the API to the database.",
  "How does this project handle authentication?",
  "Which tests should I run before opening a pull request?",
];

const GENERAL_STARTER_PROMPTS = [
  "When should I add a database index?",
  "How do I debug a slow React render?",
  "Walk me through a safe database migration.",
  "How can I retry failed requests without duplicating writes?",
];

const modes = [
  { id: "project", label: "Codebase", icon: FolderGit2 },
  { id: "general", label: "General", icon: MessagesSquare },
] as const;

export function ChatLanding({
  projects,
  chats,
  nextCursor,
  nextCursorId,
}: ChatLandingProps) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const input = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<"project" | "general">(
    projects.length ? "project" : "general",
  );
  const [selectedProject, setSelectedProject] = useState(
    projects.length === 1 ? projects[0].id : "",
  );
  const [draft, setDraft] = useState("");
  const [cue, setCue] = useState("");
  const project =
    mode === "project"
      ? projects.find((p) => p.id === selectedProject)
      : undefined;
  const index = useChatIndex(project?.id, project?.embeddingStatus);
  const ready = mode === "general" || index.ready;
  const pending = useRef<{ prompt: string } | null>(null);

  useEffect(() => {
    const saved = readLastProjectId();
    if (!saved) return;
    if (projects.some((p) => p.id === saved)) setSelectedProject(saved);
    else writeLastProjectId("");
  }, [projects]);

  const create = trpc.chat.create.useMutation({
    onSuccess: ({ id }) => {
      const prompt = pending.current?.prompt;
      if (prompt) stashPendingChatPrompt(id, prompt);
      void utils.chat.getAll.invalidate();
      router.push(`/chat/${id}`);
    },
    onError: (err) => {
      pending.current = null;
      toast.error(err.message || "Could not start conversation");
    },
  });
  // Keep the controls locked between the mutation resolving and the route
  // committing, including two quick Enter presses in the same render.
  const opening = create.isPending || create.isSuccess;

  const start = (prompt: string) => {
    if (pending.current) return;
    if (!ready) {
      setCue(
        !projects.length
          ? "Add a repository or switch to General."
          : !project
            ? "Choose a repository to send this question."
            : "Finish indexing this repository or switch to General.",
      );
      return;
    }
    pending.current = { prompt };
    create.mutate({
      type: mode,
      title: prompt ? prompt.replace(/\s+/g, " ").slice(0, 80) : undefined,
      projectId: project?.id,
    });
  };

  const toolbar = (
    <>
      <div
        role="group"
        aria-label="Chat mode"
        className="bg-muted inline-flex rounded-xl p-1 dark:bg-white/5"
      >
        {modes.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            disabled={opening}
            onClick={() => {
              setMode(id);
              setCue("");
            }}
            className={cn(
              "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-indigo-500",
              mode === id
                ? "bg-background text-indigo-700 shadow-xs dark:bg-white/10 dark:text-indigo-300"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
      {mode === "project" &&
        (projects.length ? (
          <Select
            value={selectedProject}
            disabled={opening}
            onValueChange={(id) => {
              setSelectedProject(id);
              writeLastProjectId(id);
              setCue("");
            }}
          >
            <SelectTrigger
              aria-label="Select project for codebase chat"
              className="h-10 max-w-full min-w-0 flex-[1_1_12rem] gap-1 rounded-xl bg-transparent text-xs shadow-none sm:max-w-64 [&>svg]:shrink-0"
            >
              <SelectValue placeholder="Choose repository" />
            </SelectTrigger>
            <SelectContent className="max-w-[min(90vw,24rem)]">
              {projects.map((p) => {
                const status = index.states[p.id]?.status ?? p.embeddingStatus;
                return (
                  <SelectItem key={p.id} value={p.id} textValue={p.name}>
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          status === "completed"
                            ? "bg-[#168477]"
                            : status === "partial"
                              ? "bg-amber-500"
                              : status === "processing"
                                ? "bg-indigo-500"
                                : status === "failed"
                                  ? "bg-destructive"
                                  : "bg-muted-foreground/40",
                        )}
                      />
                      <span className="truncate">{p.name}</span>
                      <span className="sr-only">{status ?? "pending"}</span>
                    </span>
                  </SelectItem>
                );
              })}
              <SelectSeparator />
              <Link
                href="/create-project"
                className="text-muted-foreground hover:bg-muted flex items-center gap-2 rounded-md p-2 text-xs"
              >
                <Plus className="size-4" />
                Add repository
              </Link>
            </SelectContent>
          </Select>
        ) : (
          <Button
            asChild
            size="sm"
            variant="outline"
            className="rounded-xl text-xs"
          >
            <Link href="/create-project">
              <GitBranch />
              Add repository
            </Link>
          </Button>
        ))}
    </>
  );

  return (
    <ChatWorkspace
      history={{
        initialChats: chats,
        initialNextCursor: nextCursor,
        initialNextCursorId: nextCursorId,
        projects,
      }}
      newChat={
        ready && (
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg text-xs"
            disabled={opening || Boolean(draft.trim())}
            aria-label={project ? "New codebase chat" : "New general chat"}
            onClick={() => start("")}
          >
            <Plus className="size-3.5" />
            New chat
          </Button>
        )
      }
    >
      <section className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-5 pb-12 sm:px-8 lg:px-10 lg:pb-22">
        <div className="m-auto w-full max-w-[44rem]">
          <div className="mb-7">
            <ChatIntro
              landing
              description={
                mode === "general"
                  ? "Talk through a design, debug a snippet or explore a new tool."
                  : project
                    ? "Trace a feature from its entry point to the files behind it."
                    : "Choose a repository to get answers linked to the source files."
              }
            >
              {mode === "project"
                ? "Ask your codebase"
                : "What are you building?"}
            </ChatIntro>
          </div>
          <ChatInput
            value={draft}
            inputRef={input}
            toolbar={toolbar}
            disabled={opening}
            isLoading={opening}
            onChange={(text) => {
              setDraft(text);
              setCue("");
            }}
            onSubmit={() => start(draft.trim())}
            placeholder={
              mode === "general"
                ? "Ask an engineering question…"
                : project
                  ? `Ask about ${project.name}…`
                  : "What would you like to understand?"
            }
          />
          {project && index.state && (
            <IndexingStatusBanner
              projectName={project.name}
              state={index.state}
              compact
              className="mt-2"
              busy={index.busy || opening}
              onGenerate={index.start}
              onCancel={index.cancel}
            />
          )}
          {cue && !ready && (
            <p
              role="status"
              className="mt-3 text-sm text-amber-800 dark:text-amber-300"
            >
              {cue}
            </p>
          )}
          <ChatBranches
            prompts={
              mode === "project"
                ? CODEBASE_STARTER_PROMPTS
                : GENERAL_STARTER_PROMPTS
            }
            disabled={opening}
            onSelect={(prompt) => {
              if (draft.trim()) {
                const next = draft.trimEnd() + "\n" + prompt;
                if (next.length > MAX_CHAT_MESSAGE_CHARS) {
                  toast.error(
                    "Shorten your draft before adding another question.",
                  );
                  return;
                }
                setDraft(next);
                input.current?.focus();
                return;
              }
              setDraft(prompt);
              if (ready) start(prompt);
              else {
                input.current?.focus();
                setCue(
                  project
                    ? "Finish indexing to send this question."
                    : "Choose a repository or switch to General.",
                );
              }
            }}
            append={Boolean(draft.trim())}
          />
        </div>
      </section>
    </ChatWorkspace>
  );
}
