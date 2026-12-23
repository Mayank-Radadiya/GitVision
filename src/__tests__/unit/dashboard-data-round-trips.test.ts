/**
 * T-030 — the consolidated dashboard read must cost one Neon round-trip, and
 * expose the redesigned dashboard payload in a single `db.batch()`.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/** Rows each mocked query resolves to, keyed by call sequence inside `db.batch`. */
const ROWS: Record<string, unknown[]> = {
  projects: [],
  users: [],
  commits: [],
  chart: [],
  chats: [],
  lastCommits: [],
};

let batchCalls = 0;
let batchSize = 0;

function chain(rows: unknown[]) {
  const builder: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve),
  };
  for (const method of [
    "where",
    "orderBy",
    "limit",
    "offset",
    "leftJoin",
    "innerJoin",
    "groupBy",
  ]) {
    builder[method] = () => builder;
  }
  return builder;
}

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  let commitsCallIndex = 0;
  return {
    db: {
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.projectTables) return chain(ROWS.projects);
          if (table === schema.usersTable) return chain(ROWS.users);
          if (table === schema.commitsTable) {
            commitsCallIndex += 1;
            const mod = (commitsCallIndex - 1) % 3;
            if (mod === 0) return chain(ROWS.commits);
            if (mod === 1) return chain(ROWS.chart);
            return chain(ROWS.lastCommits);
          }
          if (table === schema.projectChats) return chain(ROWS.chats);
          return chain([]);
        },
      }),
      batch: (queries: unknown[]) => {
        batchCalls++;
        batchSize = queries.length;
        return Promise.all(queries);
      },
    },
  };
});

vi.mock("@/src/lib/inngest/client", () => ({ inngest: { send: async () => {} } }));
vi.mock("@/src/lib/credits", () => ({
  spendCredits: async () => 0,
  PROJECT_CREATION_COST: 0,
  COMMIT_SUMMARY_COST: 0,
}));
vi.mock("@/src/lib/github", () => ({
  createNewProject: vi.fn(),
  getAiSummaryOfCommit: vi.fn(),
  syncIssuesAndComments: vi.fn(),
}));

import { createProjectService } from "@/features/dashboard/server/router/services/projectService";

const PROJECT = {
  id: "proj_1",
  projectName: "gitvision",
  githubUrl: "https://github.com/acme/gitvision",
  star: 1,
  forks: 2,
  totalCommits: 10,
  totalBranches: 2,
  totalContributors: 3,
  totalFiles: 100,
  languages: [
    { name: "TypeScript", color: "#3178c6", size: 800, percentage: 80 },
    { name: "Rust", color: "#dea584", size: 200, percentage: 20 },
  ],
  embeddingStatus: "completed",
  embeddingProgress: 100,
  indexedFileCount: 100,
  totalFileCount: 100,
  embeddingError: null,
  lastEmbeddingAttempt: null,
  lastSyncedAt: new Date("2026-01-03T00:00:00.000Z"),
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-03T00:00:00.000Z"),
};

const COMMIT = {
  id: "commit_1",
  commitHash: "abc1234567890",
  commitMessage: "fix: proxy allowlist\n\nLong body omitted from dashboard feed.",
  aiSummary: null,
  authorName: "dev",
  authorAvatar: "https://example.test/a.png",
  authorDate: new Date("2026-01-02T00:00:00.000Z"),
  projectId: "proj_1",
  projectName: "gitvision",
};

const CHAT = {
  id: "chat_1",
  title: "Auth middleware",
  projectId: "proj_1",
  projectName: "gitvision",
  updatedAt: new Date("2026-01-03T00:00:00.000Z"),
  firstUserMessage: "Where is the auth middleware defined?",
};

const LAST_COMMIT_DATE = new Date("2026-01-02T12:00:00.000Z");

function seed() {
  ROWS.projects = [{ ...PROJECT }];
  ROWS.users = [{ credits: 77 }];
  ROWS.commits = [{ ...COMMIT }];
  ROWS.chart = [{ date: new Date().toISOString().slice(0, 10), commits: 3 }];
  ROWS.chats = [{ ...CHAT }];
  ROWS.lastCommits = [
    { projectId: "proj_1", lastCommitDate: LAST_COMMIT_DATE },
  ];
}

function dashboard() {
  return createProjectService().getDashboardData("user_1");
}

describe("getDashboardData round-trips", () => {
  beforeEach(() => {
    batchCalls = 0;
    batchSize = 0;
    seed();
  });

  it("is one batched request with 6 statements", async () => {
    await dashboard();

    expect(batchCalls).toBe(1);
    expect(batchSize).toBe(6);
  });

  it("returns the redesigned payload without pickUp or recentActivity", async () => {
    const data = await dashboard();

    expect(Object.keys(data).sort()).toEqual([
      "commitChart",
      "languages",
      "lastCommitDate",
      "projects",
      "recentChats",
      "recentCommits",
      "stats",
    ]);
    expect((data as Record<string, unknown>).pickUp).toBeUndefined();
    expect((data as Record<string, unknown>).recentActivity).toBeUndefined();
  });
});

describe("getDashboardData derives instead of re-querying", () => {
  beforeEach(() => {
    batchCalls = 0;
    batchSize = 0;
    seed();
  });

  it("sums the stats from the project rows it already fetched", async () => {
    ROWS.projects = [
      { ...PROJECT },
      { ...PROJECT, id: "proj_2", totalCommits: 5, totalFiles: 50, languages: [] },
    ];
    ROWS.users = [];

    const { stats } = await dashboard();

    expect(stats.totalProjects).toBe(2);
    expect(stats.totalCommits).toBe(15);
    expect(stats.totalFiles).toBe(150);
    expect(stats.userCredits).toBe(0);
  });

  it("attaches per-project and global lastCommitDate", async () => {
    const data = await dashboard();

    expect(data.projects[0]?.lastCommitDate).toEqual(LAST_COMMIT_DATE);
    expect(data.lastCommitDate).toEqual(LAST_COMMIT_DATE);
  });

  it("densifies the 7-day UTC commit chart", async () => {
    const data = await dashboard();
    expect(data.commitChart).toHaveLength(7);
    expect(data.commitChart[6]?.commits).toBe(3);
  });

  it("builds the language breakdown from the same project rows", async () => {
    const { languages } = await dashboard();

    expect(languages).toEqual([
      { name: "TypeScript", color: "#3178c6", size: 800, percentage: 80 },
      { name: "Rust", color: "#dea584", size: 200, percentage: 20 },
    ]);
  });

  it("truncates recent commit messages and preserves nullable aiSummary", async () => {
    const { recentCommits } = await dashboard();

    expect(recentCommits).toEqual([
      {
        id: "commit_1",
        commitHash: "abc1234567890",
        message: "fix: proxy allowlist",
        aiSummary: null,
        authorName: "dev",
        authorAvatar: "https://example.test/a.png",
        authorDate: new Date("2026-01-02T00:00:00.000Z"),
        projectId: "proj_1",
        projectName: "gitvision",
      },
    ]);
  });

  it("returns recentChats with truncated user prompt preview", async () => {
    const { recentChats } = await dashboard();

    expect(recentChats).toEqual([
      {
        id: "chat_1",
        title: "Auth middleware",
        projectId: "proj_1",
        projectName: "gitvision",
        updatedAt: new Date("2026-01-03T00:00:00.000Z"),
        preview: "Where is the auth middleware defined?",
      },
    ]);
  });
});
