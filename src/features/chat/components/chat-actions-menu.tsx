"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Download,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/src/shared/components/ui/button";
import { Input } from "@/src/shared/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/shared/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/src/shared/components/ui/alert-dialog";
import { trpc } from "@/src/lib/trpc/client";
import {
  chatToMarkdown,
  downloadMarkdown,
  slugifyTitle,
  type ExportableMessage,
} from "../lib/export-markdown";

interface ChatActionsMenuProps {
  chatId: string;
  title: string;
  /** Header = full menu using in-memory messages. Row = lazy-fetches on export. */
  variant: "header" | "row";
  /** Present in header when messages are already loaded. */
  messages?: ExportableMessage[];
  projectName?: string | null;
  /** True when this is the open chat: deleting it navigates away. */
  isActive?: boolean;
  onRenamed?: (title: string) => void;
  onRenameRollback?: (previousTitle: string) => void;
  onDeleteStart?: () => void;
  onDeleted?: () => void;
  onDeleteRollback?: () => void;
}

const MAX_EXPORT_PAGES = 10;

export function ChatActionsMenu({
  chatId,
  title,
  variant,
  messages,
  projectName,
  isActive = false,
  onRenamed,
  onRenameRollback,
  onDeleteStart,
  onDeleted,
  onDeleteRollback,
}: ChatActionsMenuProps) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(title);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const renameMutation = trpc.chat.rename.useMutation({
    onMutate: (variables) => {
      const previousTitle = title;
      onRenamed?.(variables.title);
      return { previousTitle };
    },
    onSuccess: (data, _variables, context) => {
      if (!data.renamed) {
        if (context?.previousTitle !== undefined) {
          onRenameRollback?.(context.previousTitle);
        }
        toast.error("Chat not found — it may already be gone");
        return;
      }
      toast.success("Chat renamed");
      void utils.chat.getAll.invalidate();
      setRenaming(false);
    },
    onError: (err, _variables, context) => {
      if (context?.previousTitle !== undefined) {
        onRenameRollback?.(context.previousTitle);
      }
      // Stay in rename mode so the user can fix and retry.
      toast.error(err.message || "Could not rename chat");
    },
  });

  const deleteMutation = trpc.chat.delete.useMutation({
    onMutate: () => {
      setDeleteError(null);
      // Mark row as deleting while keeping it (and this AlertDialog) mounted so
      // the spinner and any inline error remain visible until the server settles.
      onDeleteStart?.();
    },
    onSuccess: (data) => {
      if (!data.deleted) {
        onDeleteRollback?.();
        const message = "Chat not found — it may already be gone.";
        setDeleteError(message);
        toast.error("Chat not found — it may already be gone");
        return;
      }
      onDeleted?.();
      toast.success("Chat deleted");
      setConfirmOpen(false);
      setDeleteError(null);
      void utils.chat.getAll.invalidate();
      if (isActive) {
        router.push("/chat");
        router.refresh();
      }
    },
    onError: (err) => {
      onDeleteRollback?.();
      const message = err.message || "Could not delete chat";
      setDeleteError(message);
      toast.error(message);
    },
  });

  const startRename = () => {
    setDraft(title);
    setRenaming(true);
  };

  const submitRename = () => {
    const next = draft.trim();
    if (!next || next === title) {
      setRenaming(false);
      return;
    }
    renameMutation.mutate({ chatId, title: next });
  };

  const handleExport = async () => {
    if (exporting) return;

    if (messages && messages.length > 0) {
      try {
        const md = chatToMarkdown({ title, projectName, messages });
        downloadMarkdown(`${slugifyTitle(title)}.md`, md);
        toast.success("Conversation exported as Markdown");
      } catch {
        toast.error("Could not export conversation");
      }
      return;
    }

    // Lazy export from History rows: fetch full thread and paginate older pages.
    setExporting(true);
    try {
      const initial = await utils.chat.getById.fetch({
        chatId,
        messageLimit: 100,
      });

      const collected = [...initial.messages];
      let hasMore = initial.hasMoreMessages;
      let cursor = initial.oldestCursor;
      let pagesFetched = 0;

      while (hasMore && cursor && pagesFetched < MAX_EXPORT_PAGES) {
        const older = await utils.chat.getMessages.fetch({
          chatId,
          beforeCreatedAt: cursor.createdAt,
          beforeId: cursor.id,
          limit: 100,
        });
        collected.unshift(...older.messages);
        hasMore = older.hasMoreMessages;
        cursor = older.oldestCursor;
        pagesFetched += 1;
      }

      if (collected.length === 0) {
        toast.error("No messages to export yet");
        return;
      }

      const exportable: ExportableMessage[] = collected
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
          relatedFiles: Array.isArray(m.relatedFiles)
            ? (m.relatedFiles as string[])
            : undefined,
        }));

      const md = chatToMarkdown({
        title: initial.title || title,
        projectName: initial.projectName ?? projectName,
        messages: exportable,
      });
      downloadMarkdown(`${slugifyTitle(initial.title || title)}.md`, md);
      toast.success("Conversation exported as Markdown");
    } catch {
      toast.error("Could not export conversation");
    } finally {
      setExporting(false);
    }
  };

  // Rename mode swaps the trigger for an inline editor, in the same spot.
  // Parent clicks must not leak through: the row link navigates onClick.
  if (renaming) {
    return (
      <form
        className="flex min-w-0 flex-1 items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          submitRename();
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") setRenaming(false);
          e.stopPropagation();
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          // Focus is the edit affordance: this form exists only for the rename.
          autoFocus
          onFocus={(e) => e.target.select()}
          aria-label="New chat title"
          maxLength={255}
          disabled={renameMutation.isPending}
          className="h-7 text-sm dark:border-white/[0.1] dark:bg-[#1e1e24]"
        />
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          aria-label="Save new title"
          disabled={renameMutation.isPending}
          className="h-7 w-7 shrink-0 cursor-pointer"
        >
          {renameMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cancel rename"
          onClick={() => setRenaming(false)}
          disabled={renameMutation.isPending}
          className="h-7 w-7 shrink-0 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </form>
    );
  }

  const showExport =
    variant === "row" || (variant === "header" && Boolean(messages?.length));

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for chat "${title}"`}
            onClick={(e) => e.stopPropagation()}
            className={
              variant === "header"
                ? "h-8 w-8 shrink-0 cursor-pointer"
                : "h-7 w-7 shrink-0 cursor-pointer opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 sm:data-[state=open]:opacity-100"
            }
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-48 dark:border-white/[0.08] dark:bg-[#15151a]"
          onClick={(e) => e.stopPropagation()}
        >
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              startRename();
            }}
            className="cursor-pointer"
          >
            <Pencil className="mr-2 h-4 w-4" />
            Rename
          </DropdownMenuItem>
          {showExport && (
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                void handleExport();
              }}
              disabled={exporting}
              className="cursor-pointer"
            >
              {exporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              {exporting ? "Exporting…" : "Export as Markdown"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              setConfirmOpen(true);
            }}
            disabled={deleteMutation.isPending}
            className="cursor-pointer text-red-500 hover:bg-red-500/10 hover:text-red-400 focus:bg-red-500/10 focus:text-red-400"
          >
            {deleteMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-2 h-4 w-4" />
            )}
            {deleteMutation.isPending ? "Deleting…" : "Delete"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (deleteMutation.isPending) return;
          setConfirmOpen(open);
          if (!open) setDeleteError(null);
        }}
      >
        <AlertDialogContent
          onClick={(e) => e.stopPropagation()}
          className="dark:border-white/[0.08] dark:bg-[#15151a]"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Delete chat</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete “{title}”? The conversation and
              its messages are gone for good. This cannot be undone.
            </AlertDialogDescription>
            {deleteError && (
              <p role="alert" className="text-destructive pt-1 text-xs font-medium">
                {deleteError}
              </p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Keep dialog open until mutation settles so spinner/errors render.
                e.preventDefault();
                deleteMutation.mutate({ chatId });
              }}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting…
                </>
              ) : (
                "Delete chat"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
