"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  OverviewSections,
  OverviewShell,
  SectionResult,
  WorkspaceSeed,
} from "../types/overview.types";
import type { ProjectWindow } from "../components/project-view/workspace-navigation";
import { belongsToProject } from "./use-project";
import { STALE_RESYNC_AFTER_MS } from "@/src/lib/project-status";

export type Widget<T> = {
  data?: T;
  stream?: Promise<SectionResult<T>>;
  failed: boolean;
  fetching: boolean;
  retry: () => void;
};
class OverviewError extends Error {
  constructor(readonly status: number) {
    super("Overview request failed");
  }
}

async function read<K extends keyof OverviewSections | "shell">(
  projectId: string,
  section: K,
  signal: AbortSignal,
  days?: ProjectWindow,
): Promise<(OverviewSections & { shell: OverviewShell })[K]> {
  const url = `/api/projects/${encodeURIComponent(projectId)}/overview?section=${section}${days ? `&range=${days}d` : ""}`;
  const response = await fetch(url, { signal, cache: "no-store" });
  if (response.redirected) throw new OverviewError(401);
  if (!response.ok) throw new OverviewError(response.status);
  return response.json();
}
const denied = (error: unknown) =>
  error instanceof OverviewError && [401, 403, 404].includes(error.status)
    ? error.status
    : null;

function useSection<K extends keyof OverviewSections>(
  seed: WorkspaceSeed,
  shell: OverviewShell,
  section: K,
  active: boolean,
  day: string,
  days?: ProjectWindow,
) {
  type Data = OverviewSections[K];
  const { projectId, syncVersion } = shell;
  const initial =
    seed.shell.syncVersion === syncVersion &&
    (!days || (days === seed.days && day === seed.shell.asOf.slice(0, 10)))
      ? (seed.streams[section] as Promise<SectionResult<Data>> | undefined)
      : undefined;
  // Consume the server stream once. Retries and later refetches must hit the
  // endpoint even while the page still holds the original settled promise.
  const used = useRef(false);
  const previous = useRef<{
    scope: string;
    projectId: string;
    data: Data;
  } | null>(null);
  const query = useQuery<Data>({
    queryKey: [
      "overview",
      { input: { projectId } },
      section,
      seed.scope,
      syncVersion,
      ...(days ? [day, days] : []),
    ],
    enabled: active,
    staleTime: 60_000,
    retry: false,
    placeholderData: (previous, query) =>
      query?.queryKey[3] === seed.scope &&
      belongsToProject(query.queryKey, projectId)
        ? previous
        : undefined,
    queryFn: async (context) => {
      if (
        initial &&
        !used.current &&
        context.client.getQueryData(context.queryKey) === undefined
      ) {
        used.current = true;
        const result = await initial;
        if (!result.ok) throw new OverviewError(503);
        return result.data;
      }
      return read(projectId, section, context.signal, days);
    },
  });
  useEffect(() => {
    if (query.data && !query.isPlaceholderData)
      previous.current = { scope: seed.scope, projectId, data: query.data };
  }, [query.data, query.isPlaceholderData, projectId, seed.scope]);
  const lastGood =
    previous.current?.scope === seed.scope &&
    previous.current.projectId === projectId
      ? previous.current.data
      : undefined;
  const lock = useRef(false);
  const widget: Widget<Data> = {
    data: query.data ?? (query.isError ? lastGood : undefined),
    stream: query.isPending && !query.errorUpdatedAt ? initial : undefined,
    failed: query.isError,
    fetching: query.isFetching,
    retry: () => {
      if (lock.current || query.isFetching) return;
      lock.current = true;
      void query.refetch({ cancelRefetch: false }).finally(() => {
        lock.current = false;
      });
    },
  };
  return { widget, denied: denied(query.error) };
}

export function useOverview(
  seed: WorkspaceSeed,
  days: ProjectWindow,
  active: boolean,
) {
  const client = useQueryClient();
  const { projectId } = seed.shell;
  const [day, setDay] = useState(seed.shell.asOf.slice(0, 10));
  const key = [
    "overview",
    { input: { projectId } },
    "shell",
    seed.scope,
    seed.shell.asOf,
  ];
  const status = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => read(projectId, "shell", signal),
    initialData: seed.shell,
    initialDataUpdatedAt: Date.parse(seed.shell.asOf),
    staleTime: 30_000,
    retry: false,
    refetchInterval: (q) => {
      if (denied(q.state.error)) return false;
      const s = q.state.data;
      return s &&
        (["queued", "syncing"].includes(s.syncStatus) ||
          ["pending", "processing"].includes(s.embeddingStatus))
        ? 5000
        : false;
    },
  });
  const shell = status.data;
  const busy = ["queued", "syncing"].includes(shell.syncStatus);
  const lastSuccess = useRef(shell.lastSyncedAt);
  const wasBusy = useRef(busy);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (wasBusy.current && !busy) {
      setNotice(
        shell.syncStatus === "failed"
          ? "File sync failed. Try again."
          : shell.lastSyncedAt !== lastSuccess.current
            ? "File sync finished."
            : "No new file sync was recorded.",
      );
    }
    wasBusy.current = busy;
    lastSuccess.current = shell.lastSyncedAt;
  }, [busy, shell.syncStatus, shell.lastSyncedAt]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  // Re-evaluate eligibility at the freshness boundary and across UTC midnight.
  useEffect(() => {
    const ageAt = shell.lastSyncedAt
      ? Date.parse(shell.lastSyncedAt) + STALE_RESYNC_AFTER_MS
      : 0;
    const timer = setInterval(() => {
      const now = new Date();
      setDay(now.toISOString().slice(0, 10));
      if (Date.parse(shell.asOf) < ageAt && now.getTime() >= ageAt)
        void client.invalidateQueries({
          queryKey: ["overview", { input: { projectId } }],
        });
    }, 60_000);
    return () => clearInterval(timer);
  }, [client, projectId, shell.asOf, shell.lastSyncedAt]);
  const activity = useSection(seed, shell, "activity", active, day, days);
  const coverage = useSection(seed, shell, "coverage", active, day);
  const snapshot = useSection(seed, shell, "snapshot", active, day);
  const backlog = useSection(seed, shell, "backlog", active, day);
  return {
    shell,
    activity: activity.widget,
    coverage: coverage.widget,
    snapshot: snapshot.widget,
    backlog: backlog.widget,
    denied:
      denied(status.error) ??
      activity.denied ??
      coverage.denied ??
      snapshot.denied ??
      backlog.denied,
    busy,
    notice: busy
      ? shell.syncStatus === "queued"
        ? "File sync queued."
        : "Syncing files…"
      : notice,
    statusError: status.isError,
    retryStatus: () => void status.refetch({ cancelRefetch: false }),
    onRenamed: (projectName: string) => {
      client.setQueryData<OverviewShell>(key, (current) =>
        current ? { ...current, projectName } : current,
      );
    },
    onQueued: () => {
      setNotice("");
      client.setQueryData<OverviewShell>(key, (current) =>
        current ? { ...current, syncStatus: "queued" } : current,
      );
      void client.invalidateQueries({ queryKey: key });
    },
  };
}
