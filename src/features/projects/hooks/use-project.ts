/**
 * Project View — tRPC Hooks
 *
 * Type-safe hooks for project detail page data fetching.
 * Each hook subscribes to a single concern to prevent cross-rerenders.
 *
 * Hooks:
 * - useProjectDetails: Project metadata (name, stats, URL)
 * - useProjectCommits: Paginated commit list (cursor-based)
 * - useProjectFiles: Sandpack-formatted file tree
 * - useGenerateAiSummary: AI summary mutation with optimistic updates
 */

import { trpc } from "@/src/lib/trpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { FileContentMeta } from "@/src/features/dashboard/server/router/services/projectService";

// ─── Bounded client-side LRU cache for file metadata ────────────────────────

const MAX_FILE_META_CACHE_ENTRIES = 60;
const fileMetaLruCache = new Map<string, FileContentMeta>();

function fileMetaCacheKey(
  projectId: string,
  fileId: string,
  cacheVersion: string | number,
): string {
  return `${projectId}:${fileId}:${cacheVersion}`;
}

export function getCachedFileContentMeta(
  projectId: string,
  fileId: string,
  cacheVersion: string | number = 0,
): FileContentMeta | undefined {
  const key = fileMetaCacheKey(projectId, fileId, cacheVersion);
  const value = fileMetaLruCache.get(key);
  if (value === undefined) return undefined;
  fileMetaLruCache.delete(key);
  fileMetaLruCache.set(key, value);
  return value;
}

export function setCachedFileContentMeta(
  projectId: string,
  fileId: string,
  cacheVersion: string | number,
  meta: FileContentMeta,
): void {
  const key = fileMetaCacheKey(projectId, fileId, cacheVersion);
  if (fileMetaLruCache.has(key)) {
    fileMetaLruCache.delete(key);
  } else if (fileMetaLruCache.size >= MAX_FILE_META_CACHE_ENTRIES) {
    const oldest = fileMetaLruCache.keys().next().value;
    if (oldest !== undefined) fileMetaLruCache.delete(oldest);
  }
  fileMetaLruCache.set(key, meta);
}

/** Clears cached file content metadata for one project, or all projects. */
export function clearFileContentMetaCache(projectId?: string): void {
  if (!projectId) {
    fileMetaLruCache.clear();
    return;
  }
  const prefix = `${projectId}:`;
  for (const key of fileMetaLruCache.keys()) {
    if (key.startsWith(prefix)) {
      fileMetaLruCache.delete(key);
    }
  }
}

export function getFileContentMetaCacheSize(): number {
  return fileMetaLruCache.size;
}

/**
 * How often the details query re-reads a project while its index is moving.
 *
 * Named so the progress header and the poll can be read as one decision: a
 * five-second tick is only ever visible because something is re-asking.
 */
export const EMBEDDING_POLL_INTERVAL_MS = 5000;

/**
 * The slice of React Query's state this decision reads.
 *
 * Structural rather than imported so the policy can be tested as a plain
 * function — the bug this guards against is a predicate reading the wrong field
 * of the query state, which no amount of rendering would have caught.
 */
export interface PollableQueryState {
  status: string;
  data?: { embeddingStatus?: string | null } | undefined;
}

/**
 * Whether a details query is still waiting on indexing progress.
 *
 * The `status === "success"` gate is the load-bearing half. React Query keeps the
 * last successful `data` in place when a refetch fails and flips `status` to
 * `"error"` — so reading only `data.embeddingStatus` meant a project deleted
 * while its index was still running answered 404 on a five-second loop forever,
 * each tick paying the client's retry budget on the way to the same permanent
 * error. Nothing about the project was still in flight; the row was gone.
 *
 * An `error` state therefore never polls, whatever the retained data claims.
 */
export function shouldPollEmbeddingStatus(state: PollableQueryState): boolean {
  if (state.status !== "success") return false;
  return ["pending", "processing"].includes(state.data?.embeddingStatus ?? "");
}

/**
 * Fetches project details by ID.
 * Stale time: 5 minutes — project metadata rarely changes.
 */
export function useProjectDetails(projectId: string, enabled = true) {
  return trpc.project.getDetails.useQuery(
    { projectId },
    {
      enabled: enabled && !!projectId,
      staleTime: 5 * 60 * 1000,
      refetchInterval: (query) =>
        shouldPollEmbeddingStatus(query.state)
          ? EMBEDDING_POLL_INTERVAL_MS
          : false,
    },
  );
}

/**
 * Whether a cached query is scoped to one project.
 *
 * tRPC builds a query key as `[path, { input, type }]`
 * (`getQueryKeyInternal` in `@trpc/react-query`), so the input — and with it
 * the `projectId` — is one level down rather than at a fixed index. Reading it
 * through the shape rather than a hard-coded `queryKey[1]` is what lets this
 * match every project procedure at once instead of only the ones that take
 * `{ projectId }` first.
 *
 * Needed by the delete flow: a deleted project's cached entries outlive the
 * observers that were reading them by `gcTime`, and one of those observers was
 * the polling query. The predicate is exported so the teardown is testable
 * without a React tree.
 */
export function belongsToProject(
  queryKey: readonly unknown[],
  projectId: string,
): boolean {
  const input = (queryKey[1] as { input?: unknown } | undefined)?.input;
  if (typeof input !== "object" || input === null) return false;
  return (input as { projectId?: unknown }).projectId === projectId;
}

/**
 * Fetches project commits with cursor-based pagination.
 * Uses `useInfiniteQuery` pattern via tRPC's cursor support.
 */
export function useProjectCommits(projectId: string) {
  return trpc.project.getCommits.useInfiniteQuery(
    { projectId, limit: 10 },
    {
      enabled: !!projectId,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      staleTime: 60 * 1000, // 1 minute — commits update frequently
    },
  );
}

/**
 * Per-project aggregates for the overview dashboard.
 *
 * `days` selects the window the server aggregates over, so switching 7 / 30 /
 * 90 refetches rather than re-slicing: the prior-period trend, the contributor
 * counts and the daily series all have to describe the same range, and slicing
 * one wide series client-side is exactly how they drift apart.
 *
 * Stale time is short because this is the surface whose whole job is showing
 * that something changed. `placeholderData` keeps the previous window's shape on
 * screen during the switch instead of collapsing the chart to nothing.
 */
export function useProjectInsights(projectId: string, days: 7 | 30 | 90 = 30) {
  return trpc.project.getInsights.useQuery(
    { projectId, days },
    {
      enabled: !!projectId,
      staleTime: 60 * 1000,
      placeholderData: (previous) => previous,
    },
  );
}

/**
 * Fetches project files for the code viewer (Shiki).
 * Stale time: 10 minutes — files change less often than commits.
 */
export function useProjectFiles(projectId: string) {
  return trpc.project.getFiles.useQuery(
    { projectId },
    { enabled: !!projectId, staleTime: 10 * 60 * 1000 },
  );
}

/**
 * Lightweight repository list for `/code-viewer`.
 * Stale time: 5 minutes — matches repo hub expectations.
 */
export function useCodeViewerRepos() {
  return trpc.project.getCodeViewerRepos.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Fetches stored files with retrieval facts for the index-aware viewer.
 * Polls every 5s while indexing is in flight so header status, progress bar,
 * and tree index dots stay in sync automatically.
 */
export function useIndexedProjectFiles(projectId: string) {
  return trpc.project.getIndexedFiles.useQuery(
    { projectId },
    {
      enabled: !!projectId,
      staleTime: 10 * 60 * 1000,
      refetchInterval: (query) =>
        shouldPollEmbeddingStatus({
          status: query.state.status,
          data: { embeddingStatus: query.state.data?.project?.status },
        })
          ? EMBEDDING_POLL_INTERVAL_MS
          : false,
    },
  );
}

/**
 * Fetches single file code content.
 * Keeps file tree lightweight while allowing code to be loaded on demand.
 */
export function useFileContent(projectId: string, fileId: string | undefined) {
  return trpc.project.getFileContent.useQuery(
    { projectId, fileId: fileId! },
    { enabled: !!projectId && !!fileId, staleTime: Infinity },
  );
}

export interface UseFileContentMetaOptions {
  /** Cache-busting key (e.g. `lastSyncedAt` epoch or resync counter). */
  cacheVersion?: string | number;
  enabled?: boolean;
}

/**
 * Fetches single file content with safety metadata (`isBinary`, `isTruncated`,
 * `maxLineLength`, `bytes`, `lines`, `hash`).
 *
 * Uses `AbortSignal` forwarding so rapid file switching cancels superseded
 * requests cleanly, backed by a bounded client-side LRU cache invalidated on
 * project re-sync.
 */
export function useFileContentMeta(
  projectId: string,
  fileId: string | undefined,
  options?: UseFileContentMetaOptions,
) {
  const utils = trpc.useUtils();
  const cacheVersion = options?.cacheVersion ?? 0;
  const enabled = (options?.enabled ?? true) && !!projectId && !!fileId;

  return useQuery<FileContentMeta>({
    queryKey: ["code-viewer", "file-meta", projectId, fileId ?? "", cacheVersion],
    enabled,
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const targetId = fileId!;
      const cached = getCachedFileContentMeta(projectId, targetId, cacheVersion);
      if (cached) return cached;

      const meta = await utils.client.project.getFileContentMeta.query(
        { projectId, fileId: targetId },
        { signal },
      );

      if (!signal.aborted) {
        setCachedFileContentMeta(projectId, targetId, cacheVersion, meta);
      }
      return meta;
    },
  });
}

/**
 * AI summary generation mutation.
 * Moves the `getAiSummaryOfCommit` call server-side for security.
 * Includes optimistic update to show "Generating..." state immediately.
 */
export function useGenerateAiSummary(projectId: string) {
  const queryClient = useQueryClient();
  const utils = trpc.useUtils();

  return trpc.project.generateAiSummary.useMutation({
    onSuccess: () => {
      // Invalidate commit queries to refresh with new AI summary
      utils.project.getCommits.invalidate({ projectId });
    },
    onError: () => {
      // Revert optimistic update on failure
      queryClient.invalidateQueries({
        queryKey: [["project", "getCommits"]],
      });
    },
  });
}

/**
 * Fetches project issues or pull requests.
 * Stale time: 1 minute.
 */
export function useProjectIssues(projectId: string, isPullRequest: boolean) {
  return trpc.project.getIssues.useQuery(
    { projectId, isPullRequest },
    { enabled: !!projectId, staleTime: 60 * 1000 },
  );
}

/** Cursor-paged issues for the workspace. Uses the same endpoint and sync
 * invalidation as the existing query, while making older results reachable. */
export function usePaginatedProjectIssues(
  projectId: string,
  isPullRequest: boolean,
) {
  return trpc.project.getIssues.useInfiniteQuery(
    { projectId, isPullRequest, limit: 50 },
    {
      enabled: !!projectId,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      staleTime: 60 * 1000,
    },
  );
}

/**
 * Fetches comments for a specific issue.
 * Only fetches when issueId is truthy and query is enabled (expand on demand).
 * Stale time: 2 minutes.
 */
export function useIssueComments(
  issueId: string | null,
  options?: { enabled?: boolean },
) {
  return trpc.project.getIssueComments.useQuery(
    { issueId: issueId! },
    {
      staleTime: 2 * 60 * 1000,
      ...options,
      enabled: (options?.enabled ?? true) && !!issueId,
    },
  );
}

/**
 * Re-syncs issues and pull requests from GitHub.
 * Invalidates issue/PR queries on success so the UI auto-refreshes.
 */
export function useSyncIssues(projectId: string) {
  const client = useQueryClient();
  const utils = trpc.useUtils();
  return trpc.project.syncIssues.useMutation({
    onSuccess: () => {
      utils.project.getIssues.invalidate({ projectId, isPullRequest: false });
      utils.project.getIssues.invalidate({ projectId, isPullRequest: true });
      void utils.project.getInsights.invalidate({ projectId });
      void client.invalidateQueries({
        queryKey: ["overview", { input: { projectId } }, "backlog"],
      });
    },
  });
}

/**
 * Queues an incremental re-sync of the project's files.
 *
 * Fire-and-forget by design: the server returns as soon as the Inngest event
 * is queued, and `lastSyncedAt` is what actually reports completion. So
 * invalidating `getDetails` here refreshes the header immediately (the
 * timestamp is still the old one), and the next poll or a page reload picks
 * up the new value. Invalidating on a timer would be a guess at how long a
 * tarball takes; the staleness cron guarantees the value converges either way.
 */
export function useResyncProject(projectId: string) {
  const queryClient = useQueryClient();
  const utils = trpc.useUtils();
  return trpc.project.resync.useMutation({
    onSuccess: () => {
      clearFileContentMetaCache(projectId);
      void utils.project.getDetails.invalidate({ projectId });
      void utils.project.getIndexedFiles.invalidate({ projectId });
      void utils.project.getFileContent.invalidate({ projectId });
      void utils.project.getFileContentMeta.invalidate({ projectId });
      void queryClient.invalidateQueries({
        queryKey: ["code-viewer", "file-meta", projectId],
      });
    },
  });
}
