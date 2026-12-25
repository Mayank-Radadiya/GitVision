import { beforeEach, describe, expect, it, vi } from "vitest";

const CHAT_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_A = "11111111-1111-4111-8111-111111111111";
const PROJECT_B = "33333333-3333-4333-8333-333333333333";

const calls: string[] = [];
const writtenEvents: unknown[] = [];
let mockChatRow: {
  id: string;
  userId: string;
  projectId: string | null;
  type: string;
  title: string;
} | null = null;
let mockCreditAvailable = true;
let mockEmbeddingStatus = "completed";
let mockEstimatedTokens = 1000; // small project
let mockLatestMessages: Array<{ role: string; content: string }> = [];
let mockDumpTruncated = false;
let mockSearchCalled = false;
let capturedToUIMessageStreamOnError: ((error: unknown) => string) | undefined;
let streamSettled: Promise<void> = Promise.resolve();

function chain(rows: unknown[] = []) {
  const builder: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(rows).then(resolve),
  };
  for (const method of [
    "select",
    "from",
    "where",
    "limit",
    "orderBy",
    "set",
    "values",
    "returning",
    "insert",
    "update",
    "delete",
  ]) {
    builder[method] = () => builder;
  }
  return builder;
}

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  return {
    db: {
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.projectChats) {
            return chain(mockChatRow ? [mockChatRow] : []);
          }
          if (table === schema.chatMessages) {
            return chain(mockLatestMessages);
          }
          if (table === schema.projectTables) {
            return chain([
              {
                id: PROJECT_A,
                ownerId: "user_1",
                projectName: "alpha",
                embeddingStatus: mockEmbeddingStatus,
                estimatedTokens: mockEstimatedTokens,
              },
            ]);
          }
          return chain([]);
        },
      }),
      insert: () => {
        calls.push("insert-message");
        return chain();
      },
      update: () => {
        calls.push("update");
        return chain();
      },
    },
  };
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user_1" }),
}));

vi.mock("@/src/lib/rate-limit", () => ({
  enforceLimits: async () => ({ allowed: true, limit: 20, remaining: 19, scope: "user" }),
}));

vi.mock("@/src/lib/credits", () => ({
  CHAT_TURN_COST: 1,
  openCharge: async () => {
    calls.push("charge");
    if (!mockCreditAvailable) return null;
    return {
      settle: () => calls.push("settle"),
      refund: async () => {
        calls.push("refund");
      },
    };
  },
}));

vi.mock("@/src/features/rag/services/embeddings", () => ({
  generateQueryEmbedding: async () => [0.1, 0.2],
}));

vi.mock("@ai-sdk/google", () => ({
  createGoogleGenerativeAI: () => () => ({}),
}));

vi.mock("ai", () => ({
  streamText: () => {
    calls.push("streamText");
    return {
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "finish" });
          controller.close();
        },
      }),
      usage: {},
    };
  },
  generateText: async () => ({ text: "standalone" }),
  createUIMessageStream: (opts: {
    execute: (ctx: {
      writer: { write: (ev: unknown) => void; merge: () => void };
    }) => Promise<void>;
  }) => {
    streamSettled = opts.execute({
      writer: {
        write: (ev: unknown) => writtenEvents.push(ev),
        merge: () => {},
      },
    });
    return { pipe: () => ({}) };
  },
  createUIMessageStreamResponse: () => new Response("ok"),
  toUIMessageStream: (opts?: { onError?: (error: unknown) => string }) => {
    capturedToUIMessageStreamOnError = opts?.onError;
    return {};
  },
}));

vi.mock("@/src/features/rag/services/vector-search", () => ({
  searchSimilarCode: async () => {
    mockSearchCalled = true;
    return [
      {
        id: "emb-1",
        filePath: "src/core/engine.ts",
        chunkContent: "export function runEngine() {}",
        chunkIndex: 0,
        tokenCount: 12,
        similarity: 0.88,
      },
    ];
  },
  searchSimilarCodeInFile: async () => [],
  formatRetrievedContext: () => "File: src/core/engine.ts\nexport function runEngine() {}",
  getProjectContext: async () => ({
    languages: ["typescript"],
    totalFiles: 2,
    totalEmbeddings: 4,
  }),
  reRankResults: (results: unknown[]) => results,
  isSmallProject: (tokens: number | null) => tokens !== null && tokens < 150_000,
  getAllProjectFilesForContext: async () => "code",
  getAllProjectFilesWithSources: async () => ({
    context: "// File: src/index.ts\nexport const x = 1;",
    relatedFiles: ["src/index.ts", "README.md"],
    truncated: mockDumpTruncated,
  }),
}));

vi.mock("@/src/features/rag/services/rag/query-classifier", () => ({
  classifyQuery: () => ({
    intent: "general-question",
    targets: [],
    keywords: [],
    originalQuery: "hello",
    confidence: 0.6,
  }),
}));

vi.mock("@/src/features/rag/services/rag/context-fetcher", () => ({
  fetchContext: async () => ({ type: "file", files: [], metadata: { totalFiles: 0 } }),
  formatCodeContext: () => "",
}));

vi.mock("@/src/shared/lib/chat-history", () => ({
  getRecentChatHistoryForContext: async () => "No previous conversation.",
}));

import { POST } from "@/app/api/chat/route";

beforeEach(() => {
  calls.length = 0;
  writtenEvents.length = 0;
  mockCreditAvailable = true;
  mockEmbeddingStatus = "completed";
  mockEstimatedTokens = 1000;
  mockLatestMessages = [];
  mockDumpTruncated = false;
  mockSearchCalled = false;
  capturedToUIMessageStreamOnError = undefined;
  mockChatRow = {
    id: CHAT_ID,
    userId: "user_1",
    projectId: PROJECT_A,
    type: "project",
    title: "Project Chat",
  };
  streamSettled = Promise.resolve();
});

describe("/api/chat isolation, credit ordering, and small-project sources", () => {
  it("returns 404 when a project-mode request targets a chat belonging to another project", async () => {
    mockChatRow = {
      id: CHAT_ID,
      userId: "user_1",
      projectId: PROJECT_B,
      type: "project",
      title: "Other Project Chat",
    };

    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          messages: [{ role: "user", content: "Explain this project" }],
        }),
      }),
    );

    expect(res.status).toBe(404);
    expect(calls).not.toContain("charge");
    expect(calls).not.toContain("insert-message");
  });

  it("returns 404 when a project-mode request targets a general chat", async () => {
    mockChatRow = {
      id: CHAT_ID,
      userId: "user_1",
      projectId: null,
      type: "general",
      title: "General Chat",
    };

    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          messages: [{ role: "user", content: "Explain this project" }],
        }),
      }),
    );

    expect(res.status).toBe(404);
    expect(calls).not.toContain("charge");
    expect(calls).not.toContain("insert-message");
  });

  it.each(["pending", "processing", "failed"])(
    "does not spend a credit or write a turn for a %s index",
    async (status) => {
      mockEmbeddingStatus = status;
      const res = await POST(
        new Request("http://localhost/api/chat", {
          method: "POST",
          body: JSON.stringify({
            mode: "project",
            projectId: PROJECT_A,
            chatId: CHAT_ID,
            messages: [{ role: "user", content: "Where is the router?" }],
          }),
        }),
      );
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: "project_not_ready" });
      expect(calls).toEqual([]);
    },
  );

  it("returns 402 without inserting an orphaned user message when out of credits", async () => {
    mockCreditAvailable = false;

    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          messages: [{ role: "user", content: "Hello" }],
        }),
      }),
    );

    expect(res.status).toBe(402);
    expect(calls).toEqual(["charge"]);
    expect(calls).not.toContain("insert-message");
  });

  it("does not insert a duplicate user message on trigger=regenerate-message when already persisted", async () => {
    mockLatestMessages = [{ role: "user", content: "Hello" }];

    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          trigger: "regenerate-message",
          messages: [{ role: "user", content: "Hello" }],
        }),
      }),
    );
    await streamSettled;

    expect(res.status).toBe(200);
    expect(calls).not.toContain("insert-message");
    expect(calls).toContain("charge");
  });

  it("persists the user message on trigger=regenerate-message when prior attempt failed before insert", async () => {
    mockLatestMessages = [];

    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          trigger: "regenerate-message",
          messages: [{ role: "user", content: "Hello" }],
        }),
      }),
    );
    await streamSettled;

    expect(res.status).toBe(200);
    expect(calls).toContain("insert-message");
  });

  it("falls back to hybrid RAG when the small-project dump is truncated at the token budget", async () => {
    mockEstimatedTokens = 80_000;
    mockDumpTruncated = true;

    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          messages: [{ role: "user", content: "How does runEngine work?" }],
        }),
      }),
    );
    await streamSettled;

    expect(res.status).toBe(200);
    expect(mockSearchCalled).toBe(true);
    expect(writtenEvents).toContainEqual({
      type: "data-sources",
      data: { type: "sources", files: ["src/core/engine.ts"] },
    });
  });

  it("forwards a refunding, categorizing onError handler into toUIMessageStream", async () => {
    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          messages: [{ role: "user", content: "Hello" }],
        }),
      }),
    );
    await streamSettled;

    expect(res.status).toBe(200);
    expect(typeof capturedToUIMessageStreamOnError).toBe("function");

    const errorPayload = capturedToUIMessageStreamOnError!({
      name: "APICallError",
      statusCode: 429,
    });
    expect(JSON.parse(errorPayload)).toMatchObject({ code: "rate_limited" });
    expect(calls).toContain("refund");
  });

  it.each(["completed", "partial"])("emits data-sources for a %s small-project index", async (status) => {
    mockEmbeddingStatus = status;
    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectId: PROJECT_A,
          chatId: CHAT_ID,
          messages: [{ role: "user", content: "Summarize this repo" }],
        }),
      }),
    );
    await streamSettled;

    expect(res.status).toBe(200);
    expect(writtenEvents).toContainEqual({
      type: "data-sources",
      data: { type: "sources", files: ["src/index.ts", "README.md"] },
    });
  });
});
