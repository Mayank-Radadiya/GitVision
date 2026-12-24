"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "@/src/lib/trpc/client";
import { belongsToProject } from "@/features/projects/hooks/use-project";
import { isSearchableIndexingStatus } from "@/src/lib/indexing-status";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/shared/components/ui/alert-dialog";

export function useProjectActionController(
  projectId: string,
  status?: string | null,
  syncBusy = false,
  onQueued?: () => void,
) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const queryClient = useQueryClient();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const chatLock = useRef(false);
  const syncLock = useRef(false);
  const deleteLock = useRef(false);
  const pendingPromptRef = useRef<string | null>(null);
  const deleteTrigger = useRef<HTMLElement | null>(null);
  const remove = trpc.project.delete.useMutation({
    // Deleting is not a flaky operation. Retrying it after a timeout risks a
    // second delete against a row that is already gone, reported to the user as
    // a failure for something that worked.
    retry: false,
    onSuccess: async () => {
      setDeleteOpen(false);

      // Purge this project's cached queries before navigating away, not after.
      // `router.push` unmounts the observers, but it does not delete what they
      // were reading: the entries outlive them by `gcTime`, and the `getDetails`
      // observer is the one carrying a `refetchInterval`. Navigating first left a
      // live poll asking about a row that had just been deleted — a 404 on a
      // five-second loop, in a cache the user could still navigate back into.
      const isThisProject = (query: { queryKey: readonly unknown[] }) =>
        belongsToProject(query.queryKey, projectId);
      // Cancelling aborts in-flight fetches and reverts their optimistic state;
      // removing before those settle would let a late response recreate the
      // entry behind us.
      await queryClient.cancelQueries({ predicate: isThisProject });
      queryClient.removeQueries({ predicate: isThisProject });

      void utils.project.getAll.invalidate();
      void utils.project.getDashboardData.invalidate();
      toast.success("Project deleted");
      router.push("/dashboard");
      router.refresh();
    },
    onError: (error) =>
      toast.error(error.message || "Couldn’t delete this project"),
    onSettled: () => {
      deleteLock.current = false;
    },
  });
  const sync = trpc.project.resync.useMutation({
    retry: false,
    onSuccess: (result) => {
      onQueued?.();
      void utils.project.getDetails.invalidate({ projectId });
      toast.success(
        result.alreadyQueued
          ? "File sync is already in progress."
          : "File sync queued. It runs in the background.",
      );
    },
    onError: (error) => toast.error(error.message || "Couldn’t start sync"),
    onSettled: () => {
      syncLock.current = false;
    },
  });
  const chat = trpc.chat.create.useMutation({
    onSuccess: (data) => {
      const prompt = pendingPromptRef.current;
      pendingPromptRef.current = null;
      const href = prompt
        ? `/chat/${data.id}?q=${encodeURIComponent(prompt)}`
        : `/chat/${data.id}`;
      router.push(href);
    },
    onError: (error) => {
      pendingPromptRef.current = null;
      toast.error(error.message || "Couldn’t open a project chat");
    },
    onSettled: () => {
      pendingPromptRef.current = null;
      chatLock.current = false;
    },
  });
  const canAsk = isSearchableIndexingStatus(status ?? "");
  const removeMutate = remove.mutate;
  const syncMutate = sync.mutate;
  const chatMutate = chat.mutate;

  const requestDelete = useCallback(() => {
    const active =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    deleteTrigger.current = active?.closest('[role="menu"]')
      ? document.querySelector<HTMLElement>(
          '[aria-label="Project actions menu"]',
        )
      : active;
    setDeleteOpen(true);
  }, []);

  const restoreDeleteFocus = useCallback(() => {
    if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus();
  }, []);

  const confirmDelete = useCallback(() => {
    if (deleteLock.current || syncLock.current) return;
    deleteLock.current = true;
    removeMutate({ projectId });
  }, [projectId, removeMutate]);

  const syncProject = useCallback(() => {
    if (syncBusy || syncLock.current || deleteLock.current) return;
    syncLock.current = true;
    syncMutate({ projectId });
  }, [projectId, syncMutate, syncBusy]);

  const askAI = useCallback(() => {
    if (!canAsk || chatLock.current || deleteLock.current) return;
    pendingPromptRef.current = null;
    chatLock.current = true;
    chatMutate({ type: "project", projectId });
  }, [canAsk, chatMutate, projectId]);

  const askAIWithPrompt = useCallback(
    (prompt: string) => {
      if (!canAsk || chatLock.current || deleteLock.current) return;
      const trimmed = prompt.trim();
      pendingPromptRef.current = trimmed.length > 0 ? trimmed : null;
      chatLock.current = true;
      chatMutate({ type: "project", projectId });
    },
    [canAsk, chatMutate, projectId],
  );

  return useMemo(
    () => ({
      canAsk,
      asking: chat.isPending,
      syncing: sync.isPending || syncBusy,
      deleting: remove.isPending,
      deleteOpen,
      setDeleteOpen,
      requestDelete,
      restoreDeleteFocus,
      confirmDelete,
      syncProject,
      askAI,
      askAIWithPrompt,
    }),
    [
      askAI,
      askAIWithPrompt,
      canAsk,
      chat.isPending,
      confirmDelete,
      deleteOpen,
      remove.isPending,
      requestDelete,
      restoreDeleteFocus,
      sync.isPending,
      syncBusy,
      syncProject,
    ],
  );
}

type ProjectActions = ReturnType<typeof useProjectActionController>;
const ActionsContext = createContext<ProjectActions | null>(null);
export function useProjectActions() {
  const actions = useContext(ActionsContext);
  if (!actions)
    throw new Error("Project actions require ProjectActionsProvider");
  return actions;
}

export function ProjectActionsProvider({
  actions,
  projectName,
  children,
}: {
  actions: ProjectActions;
  projectName: string;
  children: ReactNode;
}) {
  return (
    <ActionsContext.Provider value={actions}>
      {children}
      <AlertDialog
        open={actions.deleteOpen}
        onOpenChange={(open) => {
          if (!actions.deleting) actions.setDeleteOpen(open);
        }}
      >
        <AlertDialogContent
          className="project-workspace"
          overlayClassName="project-workspace bg-black/35 backdrop-blur-none"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            actions.restoreDeleteFocus();
          }}
          onEscapeKeyDown={(e) => {
            if (actions.deleting) e.preventDefault();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes {projectName} and its project data from
              GitVision. Your GitHub repository will remain available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actions.deleting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={actions.confirmDelete}
              disabled={actions.deleting || actions.syncing}
            >
              {actions.deleting ? "Deleting…" : "Delete project"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ActionsContext.Provider>
  );
}
