import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphQLRepoData } from "@/src/lib/github/types";

type Row = Record<string, unknown>;
const { graphql } = vi.hoisted(() => ({ graphql: vi.fn() }));
vi.mock("@/src/lib/github/client", () => ({ getOctokit: () => ({ graphql }) }));
let stored: Map<string, Row>;
let updates: Row[];
let batches: number;
let failBatch: number | undefined;
vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: (rows: Row[]) => ({
        onConflictDoNothing: async () => {
          batches++;
          if (batches === failBatch) throw new Error("DB unavailable");
          for (const row of rows) {
            const key = String(row.commitHash);
            if (!stored.has(key)) stored.set(key, row);
          }
        },
      }),
    }),
    update: () => ({
      set: (data: Row) => ({
        where: async () => {
          updates.push(data);
        },
      }),
    }),
  },
}));
vi.mock("@/src/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { refreshRepositoryMetadata } from "@/src/lib/github/services/project";
import { GITHUB_CONFIG } from "@/src/lib/github/constants";

function repository(count = 15): GraphQLRepoData {
  return {
    repository: {
      description: "A changed description",
      stargazerCount: 42,
      forkCount: 7,
      diskUsage: 50,
      refs: { totalCount: 4 },
      mentionableUsers: { totalCount: 3 },
      languages: {
        edges: [
          { size: 75, node: { name: "TypeScript", color: "blue" } },
          { size: 25, node: { name: "CSS", color: null } },
        ],
      },
      defaultBranchRef: {
        name: "develop",
        target: {
          history: {
            totalCount: 1200,
            nodes: Array.from({ length: count }, (_, i) => ({
              oid: `hash-${i}`,
              message: `Commit ${i}`,
              messageHeadline: `Commit ${i}`,
              authoredDate: "2026-12-25T00:00:00Z",
              committedDate: "2026-12-25T00:00:00Z",
              author: null,
              committer: null,
            })),
          },
        },
      },
    },
  };
}

beforeEach(() => {
  stored = new Map([
    ["older", { commitHash: "older", aiSummary: "Keep this" }],
  ]);
  updates = [];
  batches = 0;
  failBatch = undefined;
  graphql.mockReset().mockResolvedValue(repository());
});

describe("bounded metadata and commit refresh", () => {
  it("refreshes repository analytics and the latest history without replacing old summaries", async () => {
    stored.set("hash-0", { commitHash: "hash-0", aiSummary: "Reviewed" });
    await refreshRepositoryMetadata("https://github.com/acme/widget", "p1");
    expect(graphql.mock.calls[0][1]).toMatchObject({
      commitCount: GITHUB_CONFIG.INITIAL_COMMIT_COUNT,
    });
    expect(updates[0]).toMatchObject({
      star: 42,
      forks: 7,
      totalBranches: 4,
      totalContributors: 3,
      totalCommits: 1200,
      description: "A changed description",
      defaultBranch: "develop",
      languages: [
        { name: "TypeScript", percentage: 75 },
        { name: "CSS", percentage: 25 },
      ],
    });
    expect(stored.size).toBe(16);
    expect(stored.get("hash-0")?.aiSummary).toBe("Reviewed");
    expect(stored.has("older")).toBe(true);
  });

  it("recovers a failed batch on replay and publishes metadata only after all inserts succeed", async () => {
    failBatch = 2;
    await expect(
      refreshRepositoryMetadata("https://github.com/acme/widget", "p1"),
    ).rejects.toThrow("DB unavailable");
    expect(stored.size).toBe(11);
    expect(updates).toEqual([]);
    failBatch = undefined;
    await refreshRepositoryMetadata("https://github.com/acme/widget", "p1");
    expect(stored.size).toBe(16);
    expect(updates).toHaveLength(1);
  });

  it("leaves all stored metadata and commits untouched when GitHub fails", async () => {
    graphql.mockRejectedValue(new Error("GitHub unavailable"));
    await expect(
      refreshRepositoryMetadata("https://github.com/acme/widget", "p1"),
    ).rejects.toThrow("GitHub unavailable");
    expect(stored.size).toBe(1);
    expect(updates).toEqual([]);
  });

  it("refreshes an empty default branch without deleting previously valid history", async () => {
    const data = repository();
    data.repository.defaultBranchRef = null;
    graphql.mockResolvedValue(data);
    await refreshRepositoryMetadata("https://github.com/acme/widget", "p1");
    expect(updates[0]).toMatchObject({ totalCommits: 0, defaultBranch: null });
    expect(stored.has("older")).toBe(true);
  });
});
