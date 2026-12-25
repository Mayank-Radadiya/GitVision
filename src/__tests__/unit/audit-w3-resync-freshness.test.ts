import { beforeEach, describe, expect, it, vi } from "vitest";

const { handlers, refresh, diff, ingest } = vi.hoisted(() => ({
  handlers: new Map<string, (args: unknown) => Promise<unknown>>(),
  refresh: vi.fn(),
  diff: vi.fn(),
  ingest: vi.fn(),
}));
let results: Record<string, unknown>[][];
let updates: Record<string, unknown>[];
vi.mock("@/src/lib/inngest/client", () => ({
  inngest: {
    createFunction: (
      config: { id: string },
      handler: (args: unknown) => Promise<unknown>,
    ) => {
      handlers.set(config.id, handler);
      return { id: config.id };
    },
  },
}));
vi.mock("@/src/lib/github/services/project", () => ({
  refreshRepositoryMetadata: refresh,
}));
vi.mock("@/src/lib/github", () => ({
  resyncRepositoryFiles: diff,
  getRepositoryFiles: vi.fn(),
  syncIssuesAndComments: vi.fn(),
}));
vi.mock("@/src/features/rag/services/rag-ingestion", () => ({
  processFileForRag: ingest,
}));
vi.mock("@/src/features/rag/services/rag/briefing-generator", () => ({
  generateRepoBriefing: async () => null,
}));
vi.mock("@/src/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/db", () => ({
  db: {
    select: () => query(),
    update: () => query(),
  },
}));
function query() {
  let write = false;
  const builder = {
    from: () => builder,
    where: () => builder,
    limit: () => builder,
    set: (data: Record<string, unknown>) => {
      write = true;
      updates.push(data);
      return builder;
    },
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve(write ? [] : (results.shift() ?? [])).then(resolve),
  };
  return builder;
}

import { resyncProject } from "@/src/lib/inngest/functions";
const run = () => {
  void resyncProject;
  return handlers.get("resync-project")!({
    event: { data: { projectId: "p1" } },
    step: { run: async (_name: string, fn: () => Promise<unknown>) => fn() },
  });
};

beforeEach(() => {
  results = [
    [
      {
        githubUrl: "https://github.com/acme/widget",
        lastSyncedCommitSha: "old-sha",
      },
    ],
  ];
  updates = [];
  refresh.mockReset().mockResolvedValue(undefined);
  diff
    .mockReset()
    .mockResolvedValue({
      changedFileIds: [],
      removed: 0,
      unchanged: 1,
      totalSeen: 1,
      truncated: false,
      commitSha: "new-sha",
    });
  ingest.mockReset();
});

describe("resync freshness", () => {
  it("refreshes metadata and commits even if the repository has no source changes", async () => {
    await expect(run()).resolves.toMatchObject({ success: true, changed: 0 });
    expect(refresh).toHaveBeenCalledWith(
      "https://github.com/acme/widget",
      "p1",
    );
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      diff.mock.invocationCallOrder[0],
    );
    expect(updates.at(-1)).toMatchObject({
      syncStatus: "ready",
      lastSyncedAt: expect.any(Date),
    });
  });

  it("does not mark stale analytics fresh or reconcile files after metadata refresh fails", async () => {
    refresh.mockRejectedValueOnce(new Error("GitHub unavailable"));
    await expect(run()).rejects.toThrow("GitHub unavailable");
    expect(diff).not.toHaveBeenCalled();
    expect(updates.every((update) => !("lastSyncedAt" in update))).toBe(true);
  });

  it("reports failed delta indexing and retains the previous successful freshness timestamp", async () => {
    diff.mockResolvedValue({
      changedFileIds: ["f1"],
      removed: 0,
      unchanged: 0,
      added: 0,
      modified: 1,
      totalSeen: 1,
      truncated: false,
    });
    results.push(
      [{ embeddingStatus: "completed" }],
      [{ id: "f1", fileName: "a.ts", code: "export const changed = true;" }],
      [{ total: 5 }],
      [{ total: 1 }],
      [{ total: 0 }],
    );
    ingest.mockResolvedValue({
      filePath: "a.ts",
      error: "provider unavailable",
      skipped: false,
    });
    await expect(run()).resolves.toMatchObject({ success: false, errors: 1 });
    expect(updates.at(-1)).toMatchObject({
      syncStatus: "failed",
      lastSyncError: expect.stringContaining("provider unavailable"),
    });
    expect(updates.every((update) => !("lastSyncedAt" in update))).toBe(true);
  });
});
