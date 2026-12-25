/**
 * Bounded client-side cache for `/api/embeddings?projectId=...` snapshots.
 * Avoids redundant status polls when toggling between repos while supporting
 * explicit invalidation on generate / retry / cancel / re-index.
 */

export interface EmbeddingStatusSnapshot {
  status: string;
  progress: number;
  error?: string | null;
  indexedFileCount: number;
  totalFileCount: number;
}

interface CacheEntry {
  data: EmbeddingStatusSnapshot;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 50;
const TTL_READY_MS = 20_000;
const TTL_IDLE_MS = 8_000;

const cache = new Map<string, CacheEntry>();

function pruneIfNeeded(): void {
  if (cache.size < MAX_CACHE_ENTRIES) return;
  const oldestKey = cache.keys().next().value;
  if (oldestKey !== undefined) cache.delete(oldestKey);
}

export function getCachedEmbeddingStatus(
  projectId: string,
): EmbeddingStatusSnapshot | null {
  const entry = cache.get(projectId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(projectId);
    return null;
  }
  return entry.data;
}

export function setCachedEmbeddingStatus(
  projectId: string,
  data: EmbeddingStatusSnapshot,
): void {
  // Never cache active processing state — callers want fresh progress.
  if (data.status === "processing") {
    cache.delete(projectId);
    return;
  }
  pruneIfNeeded();
  const ttl =
    data.status === "completed" || data.status === "partial"
      ? TTL_READY_MS
      : TTL_IDLE_MS;
  cache.set(projectId, {
    data,
    expiresAt: Date.now() + ttl,
  });
}

export function invalidateEmbeddingStatus(projectId: string): void {
  cache.delete(projectId);
}

export async function fetchEmbeddingStatus(
  projectId: string,
  options?: { signal?: AbortSignal; skipCache?: boolean },
): Promise<EmbeddingStatusSnapshot | null> {
  if (!options?.skipCache) {
    const cached = getCachedEmbeddingStatus(projectId);
    if (cached) return cached;
  }

  const res = await fetch(
    `/api/embeddings?projectId=${encodeURIComponent(projectId)}`,
    { signal: options?.signal },
  );
  if (!res.ok) return null;

  const raw = (await res.json()) as Partial<EmbeddingStatusSnapshot>;
  const snapshot: EmbeddingStatusSnapshot = {
    status: typeof raw.status === "string" ? raw.status : "pending",
    progress: typeof raw.progress === "number" ? raw.progress : 0,
    error: raw.error ?? null,
    indexedFileCount:
      typeof raw.indexedFileCount === "number" ? raw.indexedFileCount : 0,
    totalFileCount:
      typeof raw.totalFileCount === "number" ? raw.totalFileCount : 0,
  };

  if (options?.signal?.aborted) return null;
  setCachedEmbeddingStatus(projectId, snapshot);
  return snapshot;
}
