"use client";

import { useEffect, useRef, useState } from "react";
import { isTerminalIndexingStatus } from "@/src/lib/indexing-status";
import type { IndexingProgressEvent } from "@/src/lib/embedding-progress";
import { trpc } from "@/src/lib/trpc/client";

export interface LiveIndexingProgress {
  status: string;
  percentage: number;
  indexedFileCount: number;
  totalFileCount: number;
  error: string | null;
}

function parseProgressMessage(raw: string): IndexingProgressEvent | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.status !== "string") return null;
    return {
      status: obj.status,
      phase: (typeof obj.phase === "string" ? obj.phase : "queued") as IndexingProgressEvent["phase"],
      percentage: typeof obj.percentage === "number" ? obj.percentage : 0,
      indexedFileCount:
        typeof obj.indexedFileCount === "number" ? obj.indexedFileCount : 0,
      totalFileCount:
        typeof obj.totalFileCount === "number" ? obj.totalFileCount : 0,
      error: typeof obj.error === "string" ? obj.error : null,
    };
  } catch {
    return null;
  }
}

/**
 * Cap concurrent SSE streams opened from `/dashboard` so users with many
 * simultaneously-indexing repos cannot exhaust the 30/min `embeddingsRead` limit.
 */
const MAX_CONCURRENT_PROGRESS_STREAMS = 3;

export function useIndexingProgressStreams(
  projects: { id: string; embeddingStatus: string }[],
): Record<string, LiveIndexingProgress> {
  const utils = trpc.useUtils();
  const utilsRef = useRef(utils);
  useEffect(() => {
    utilsRef.current = utils;
  });
  const [liveById, setLiveById] = useState<Record<string, LiveIndexingProgress>>(
    {},
  );
  const invalidatedIdsRef = useRef<Set<string>>(new Set());

  const activeIdsKey = projects
    .filter((p) => !isTerminalIndexingStatus(p.embeddingStatus))
    .slice(0, MAX_CONCURRENT_PROGRESS_STREAMS)
    .map((p) => p.id)
    .sort()
    .join(",");

  useEffect(() => {
    const activeIds = activeIdsKey ? activeIdsKey.split(",").filter(Boolean) : [];
    const activeSet = new Set(activeIds);

    // Prune live overrides and invalidation locks once a project returns to a
    // terminal status on the server so a subsequent re-sync starts clean.
    setLiveById((prev) => {
      let changed = false;
      const next: Record<string, LiveIndexingProgress> = {};
      for (const [id, value] of Object.entries(prev)) {
        if (activeSet.has(id)) {
          next[id] = value;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    for (const id of [...invalidatedIdsRef.current]) {
      if (!activeSet.has(id)) {
        invalidatedIdsRef.current.delete(id);
      }
    }

    if (activeIds.length === 0) return;

    const sources: EventSource[] = [];

    for (const projectId of activeIds) {
      invalidatedIdsRef.current.delete(projectId);
      const es = new EventSource(
        `/api/embeddings/progress?projectId=${encodeURIComponent(projectId)}`,
      );
      sources.push(es);

      es.onmessage = (event) => {
        const parsed = parseProgressMessage(String(event.data));
        if (!parsed) return;

        setLiveById((prev) => ({
          ...prev,
          [projectId]: {
            status: parsed.status,
            percentage: parsed.percentage,
            indexedFileCount: parsed.indexedFileCount,
            totalFileCount: parsed.totalFileCount,
            error: parsed.error,
          },
        }));

        if (isTerminalIndexingStatus(parsed.status)) {
          es.close();
          if (!invalidatedIdsRef.current.has(projectId)) {
            invalidatedIdsRef.current.add(projectId);
            void utilsRef.current.project.getDashboardData.invalidate();
          }
        }
      };

      es.onerror = () => {
        es.close();
      };
    }

    return () => {
      for (const es of sources) {
        es.close();
      }
    };
  }, [activeIdsKey]);

  return liveById;
}
