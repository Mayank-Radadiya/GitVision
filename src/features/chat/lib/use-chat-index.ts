"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import type { IndexingProgressEvent } from "@/src/lib/embedding-progress";
import {
  isIndexingInFlight,
  isSearchableIndexingStatus,
} from "@/src/lib/indexing-status";
import type { IndexingStateInfo } from "../components/indexing-status-banner";
import {
  fetchEmbeddingStatus,
  invalidateEmbeddingStatus,
} from "./embedding-cache";

// Only subscribe to the selected repository. Snapshots are keyed by project
// so an in-flight request can never change the next project's readiness.
export function useChatIndex(
  projectId: string | null | undefined,
  initialStatus?: string | null,
  initialError?: string | null,
) {
  const [states, setStates] = useState<Record<string, IndexingStateInfo>>({});
  const [revision, setRevision] = useState(0);
  const [changing, setChanging] = useState<string | null>(null);
  const queuedUntil = useRef(new Map<string, number>());

  const state = projectId
    ? (states[projectId] ?? {
        status: initialStatus ?? "pending",
        progress: initialStatus === "completed" ? 100 : 0,
        error: initialError,
      })
    : null;

  const refresh = useCallback(() => {
    if (projectId) invalidateEmbeddingStatus(projectId);
    setRevision((n) => n + 1);
  }, [projectId]);

  const busy = Boolean(projectId && changing === projectId);

  useEffect(() => {
    if (!projectId || busy) return;
    const controller = new AbortController();
    const { signal } = controller;
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 3000;
    let watching =
      initialStatus === "processing" || queuedUntil.current.has(projectId);
    const publish = (data: IndexingStateInfo) => {
      if (signal.aborted) return;
      setStates((prev) => ({ ...prev, [projectId]: data }));
    };

    const read = async (fresh = false) => {
      const snapshot = await fetchEmbeddingStatus(projectId, {
        signal,
        skipCache: fresh,
      }).catch(() => null);
      if (signal.aborted) return;

      // POST queues work. The previous run's final status can still be
      // visible until the worker claims the repository.
      if (
        Date.now() < (queuedUntil.current.get(projectId) ?? 0) &&
        snapshot &&
        !isIndexingInFlight(snapshot.status)
      ) {
        timer = setTimeout(() => void read(true), 3000);
        return;
      }
      if (snapshot) {
        queuedUntil.current.delete(projectId);
        publish(snapshot);
        watching = isIndexingInFlight(snapshot.status);
      }
      if (!watching) return;
      if (!snapshot || typeof EventSource === "undefined") {
        timer = setTimeout(() => void read(true), delay);
        delay = Math.min(delay * 2, 30000);
        return;
      }
      source = new EventSource(
        `/api/embeddings/progress?projectId=${encodeURIComponent(projectId)}`,
      );
      source.onmessage = ({ data }) => {
        if (signal.aborted) return;
        let event: IndexingProgressEvent;
        try {
          event = JSON.parse(data);
        } catch {
          return;
        }
        if (!event || typeof event.status !== "string") return;
        delay = 3000;
        publish({
          status: event.status,
          progress: event.percentage ?? 0,
          indexedFileCount: event.indexedFileCount,
          totalFileCount: event.totalFileCount,
          error: event.error,
        });
        if (!isIndexingInFlight(event.status)) {
          invalidateEmbeddingStatus(projectId);
          source?.close();
        }
      };
      source.onerror = () => {
        source?.close();
        if (signal.aborted) return;
        // The server also closes healthy connections after five minutes.
        // Recheck before reconnecting, since the job may have finished.
        timer = setTimeout(() => void read(true), delay);
        delay = Math.min(delay * 2, 30000);
      };
    };
    void read(watching);
    return () => {
      controller.abort();
      clearTimeout(timer);
      source?.close();
    };
  }, [projectId, busy, revision, initialStatus]);

  const change = async (start: boolean) => {
    if (!projectId || changing) return;
    setChanging(projectId);
    invalidateEmbeddingStatus(projectId);
    try {
      const res = start
        ? await fetch("/api/embeddings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ projectId }),
          })
        : await fetch(
            `/api/embeddings?projectId=${encodeURIComponent(projectId)}`,
            { method: "DELETE" },
          );
      // A second tab may already have started a run. Follow it.
      if (!res.ok && !(start && res.status === 409)) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not update indexing");
      }
      if (start && res.ok)
        queuedUntil.current.set(projectId, Date.now() + 15000);
      else queuedUntil.current.delete(projectId);
      setStates((prev) => ({
        ...prev,
        [projectId]: { status: start ? "processing" : "pending", progress: 0 },
      }));
      if (!start) toast.success("Indexing cancelled");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not update indexing",
      );
    } finally {
      invalidateEmbeddingStatus(projectId);
      setChanging(null);
    }
  };

  return {
    state,
    states,
    refresh,
    ready: !busy && isSearchableIndexingStatus(state?.status ?? ""),
    busy: changing !== null,
    start: () => void change(true),
    cancel: () => void change(false),
  };
}
