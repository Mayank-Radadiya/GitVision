import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const CHAT_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "user_1";

interface RecordedQuery {
  fields: Record<string, unknown> | undefined;
  where?: SQL;
  leftJoins: unknown[];
  from: unknown;
}

const queries: RecordedQuery[] = [];
let mockResponses: unknown[][] = [];

function nextRows() {
  return mockResponses.shift() ?? [];
}

function makeChain(fields?: Record<string, unknown>) {
  const entry: RecordedQuery = { fields, leftJoins: [], from: undefined };
  queries.push(entry);
  const rows = nextRows();
  const chain: Record<string, unknown> = {
    from: (table: unknown) => {
      entry.from = table;
      return chain;
    },
    leftJoin: (target: unknown) => {
      entry.leftJoins.push(target);
      return chain;
    },
    where: (condition: SQL) => {
      entry.where = condition;
      return chain;
    },
    orderBy: () => chain,
    limit: () => Promise.resolve(rows),
  };
  return chain;
}

vi.mock("@/db", () => ({
  db: {
    select: (fields?: Record<string, unknown>) => makeChain(fields),
  },
}));

vi.mock("@/src/lib/guards", () => ({
  assertProjectOwnership: vi.fn(),
}));

import { createCallerFactory } from "@/src/lib/trpc/init";
import { chatRouter } from "@/src/features/chat/server/router/chat";

const caller = createCallerFactory(chatRouter)({
  userId: USER_ID,
  req: undefined,
  requestId: "test-req",
});

beforeEach(() => {
  queries.length = 0;
  mockResponses = [];
});

describe("chat router backend optimizations", () => {
  it("chat.getAll uses a single LEFT JOIN LATERAL and returns lean summary fields", async () => {
    mockResponses = [
      [
        {
          id: CHAT_ID,
          title: "Auth Flow",
          type: "project",
          projectId: PROJECT_ID,
          projectName: "acme/web",
          updatedAt: new Date("2026-12-23T12:00:00.000Z"),
          messageCount: 6,
          lastMessageRaw:
            "AI: Based on the codebase provided in `src/auth`, **Clerk** validates sessions.",
          lastMessageRole: "assistant",
          // Ensure extra columns from mocked drivers are not forwarded:
          userId: USER_ID,
          createdAt: new Date("2026-12-20T00:00:00.000Z"),
          embeddingStatus: "completed",
        },
      ],
    ];

    const res = await caller.getAll({ type: "all", limit: 20 });

    // 2 left joins: projects + 1 LATERAL last_msg
    expect(queries[0].leftJoins).toHaveLength(2);
    const dialect = new PgDialect();
    const lateralSql = dialect.sqlToQuery(queries[0].leftJoins[1] as SQL).sql;
    expect(lateralSql).toContain("LATERAL");
    expect(lateralSql).toContain("LIMIT 1");

    const item = res.items[0];
    expect(Object.keys(item).sort()).toEqual([
      "id",
      "lastMessageRole",
      "messageCount",
      "previewSnippet",
      "projectId",
      "projectName",
      "title",
      "type",
      "updatedAt",
    ]);
    expect(item.previewSnippet).toBe("Clerk validates sessions.");
    expect(item).not.toHaveProperty("userId");
    expect(item).not.toHaveProperty("createdAt");
    expect(item).not.toHaveProperty("embeddingStatus");
  });

  it("chat.getSources restricts paths to the caller's project chat and excludes message bodies", async () => {
    mockResponses = [[{ paths: ["src/index.ts", "package.json"] }]];
    expect(await caller.getSources({ chatId: CHAT_ID })).toEqual([
      "src/index.ts",
      "package.json",
    ]);
    expect(queries).toHaveLength(1);
    const dialect = new PgDialect();
    const scope = dialect.sqlToQuery(queries[0].where!);
    expect(scope.params).toEqual([CHAT_ID, USER_ID, "project"]);
    const paths = dialect.sqlToQuery(queries[0].fields?.paths as SQL);
    expect(paths.sql).toContain("jsonb_agg(DISTINCT");
    expect(paths.sql).toContain("'assistant'");
    expect(paths.sql).not.toContain("content");
    expect(paths.params).toEqual([CHAT_ID]);

    mockResponses = [[]];
    await expect(caller.getSources({ chatId: CHAT_ID })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("chat.getTitle returns only { id, title } and throws NOT_FOUND when missing", async () => {
    mockResponses = [[{ id: CHAT_ID, title: "Renamed" }]];
    await expect(caller.getTitle({ chatId: CHAT_ID })).resolves.toEqual({
      id: CHAT_ID,
      title: "Renamed",
    });

    mockResponses = [[]];
    await expect(caller.getTitle({ chatId: CHAT_ID })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("chat.getById omits userId, narrows message columns, and skips dependency query when non-empty", async () => {
    mockResponses = [
      [
        {
          id: CHAT_ID,
          projectId: PROJECT_ID,
          type: "project",
          title: "Existing Thread",
          createdAt: new Date("2026-12-20T00:00:00.000Z"),
          updatedAt: new Date("2026-12-23T00:00:00.000Z"),
          projectName: "acme/web",
          languages: [{ name: "TypeScript", color: null, size: 100, percentage: 100 }],
          embeddingStatus: "completed",
          embeddingError: null,
        },
      ],
      [
        {
          id: "m1",
          role: "user",
          content: "hi",
          relatedFiles: [],
          createdAt: new Date("2026-12-23T00:00:00.000Z"),
        },
      ],
    ];

    const chat = await caller.getById({ chatId: CHAT_ID });

    // Only 2 queries (chat row + messages); getProjectDependencies skipped!
    expect(queries).toHaveLength(2);
    expect(chat).not.toHaveProperty("userId");
    expect(Object.keys(queries[1].fields ?? {}).sort()).toEqual([
      "content",
      "createdAt",
      "id",
      "relatedFiles",
      "role",
    ]);
    expect(chat.dependencies).toEqual([]);
  });

  it("chat.getById loads dependencies when thread is empty", async () => {
    mockResponses = [
      [
        {
          id: CHAT_ID,
          projectId: PROJECT_ID,
          type: "project",
          title: "Empty Thread",
          createdAt: new Date("2026-12-20T00:00:00.000Z"),
          updatedAt: new Date("2026-12-23T00:00:00.000Z"),
          projectName: "acme/web",
          languages: [],
          embeddingStatus: "completed",
          embeddingError: null,
        },
      ],
      [],
      [{ code: JSON.stringify({ dependencies: { next: "15.5.0" } }) }],
    ];

    const chat = await caller.getById({ chatId: CHAT_ID });
    expect(queries).toHaveLength(3);
    expect(chat.dependencies).toEqual(["next"]);
  });
});
