/**
 * T10 — a chat turn that fails or is aborted must not cost the caller a credit.
 *
 * The credit is spent before the model is called, so any failure after that
 * point (a provider error, a timeout, the user navigating away) silently took
 * the user's money and gave them nothing for it. The refund has to happen
 * exactly once: the AI SDK can report an aborted stream through both `onError`
 * and `onFinish`, and two refunds would be an infinite-money bug.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const calls: string[] = [];
const refunds: number[] = [];

/** Captured `streamText` options, so a test can invoke `onFinish` / `onAbort`. */
let streamTextOptions: {
  onFinish?: (e: unknown) => Promise<void>;
  onAbort?: (e: unknown) => Promise<void>;
} = {};
let mockInsertError: Error | null = null;
let mockStreamParts: Array<{ type: string; reason?: string; error?: unknown }> = [
  { type: "finish" },
];

/** Captured `onError` from `createUIMessageStream`, so a test can report a failure. */
let streamOnError: ((e: unknown) => unknown) | undefined;

/** How many times the route reached the model — i.e. built an answer stream. */
let streamTextRuns = 0;

/**
 * Settles once the producer inside `createUIMessageStream` has finished (or
 * failed and been reported to `onError`), so a test can await the failure path.
 */
let streamSettled: Promise<void> = Promise.resolve();

/** Replaces the vector search the RAG fallback path uses. */
let searchSimilarCodeImpl: () => Promise<unknown[]> = async () => [];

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
            return chain([{ id: CHAT_ID, userId: "user_1" }]);
          }
          if (table === schema.projectTables) {
            return chain([
              {
                id: "p1",
                ownerId: "user_1",
                projectName: "p",
                // Indexed, so a project-mode request takes the RAG branch.
                embeddingStatus: "completed",
                estimatedTokens: 500_000,
              },
            ]);
          }
          return chain([]);
        },
      }),
      insert: () => {
        if (mockInsertError) {
          throw mockInsertError;
        }
        calls.push("insert");
        return chain();
      },
      update: () => {
        calls.push("update:users");
        return chain([{ credits: 42 }]);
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

// The real `openCharge` is stubbed here, not the primitives under it, because
// the once-only guarantee this suite pins is the handle's: it has to hold
// across the abort/error signals the route reports, which arrive separately
// and out of order. `credit-charge.test.ts` pins the handle against the
// database; this suite pins the route against the handle.
vi.mock("@/src/lib/credits", () => ({
  CHAT_TURN_COST: 1,
  openCharge: async (_userId: string, cost: number, _reason: string) => {
    calls.push("spendCredits");
    let open = true;
    return {
      settle: () => {
        calls.push("settle");
        open = false;
      },
      refund: async () => {
        if (!open) return;
        open = false;
        calls.push("refundCredits");
        refunds.push(cost);
      },
    };
  },
}));

vi.mock("@/src/features/rag/services/embeddings", () => ({
  generateQueryEmbedding: async () => [],
}));

vi.mock("@ai-sdk/google", () => ({
  createGoogleGenerativeAI: () => () => ({}),
}));

vi.mock("ai", () => ({
  // Returns a well-formed result so the route reaches `onFinish`; the tests
  // drive the finish reason themselves.
  streamText: (options: typeof streamTextOptions) => {
    streamTextRuns += 1;
    streamTextOptions = options;
    const parts = [...mockStreamParts];
    return {
      stream: new ReadableStream({
        start(controller) {
          for (const part of parts) controller.enqueue(part);
          controller.close();
        },
      }),
      usage: {},
    };
  },
  generateText: () => ({}),
  createUIMessageStream: (opts: {
    onError?: (e: unknown) => unknown;
    execute: (ctx: { writer: { merge: () => void; write: () => void } }) => Promise<void>;
  }) => {
    // Run the producer eagerly with a no-op writer, capturing the stream error
    // handler so a test can report a provider failure. Like the real SDK, a
    // rejection from `execute` is surfaced through `onError`.
    const handler = opts.onError;
    streamOnError = handler;
    streamSettled = opts
      .execute({
        writer: { merge: () => {}, write: () => {} },
      })
      .catch((error: unknown) => {
        void handler?.(error);
      });
    return {
      pipe: () => ({}),
      onError: handler,
      __onError: handler,
    };
  },
  createUIMessageStreamResponse: (o: { stream: unknown }) => {
    const response = new Response("ok");
    response.headers.set("content-type", "text/event-stream");
    void o;
    return response;
  },
  toUIMessageStream: () => ({}),
}));

vi.mock("@/src/features/rag/services/vector-search", () => ({
  searchSimilarCode: () => searchSimilarCodeImpl(),
  searchSimilarCodeInFile: async () => [],
  formatRetrievedContext: () => "",
  getProjectContext: async () => ({
    languages: ["ts"],
    totalFiles: 1,
    totalEmbeddings: 1,
  }),
  reRankResults: () => [],
  isSmallProject: () => false,
  getAllProjectFilesForContext: async () => [],
}));

vi.mock("@/src/features/rag/services/rag/query-classifier", () => ({
  classifyQuery: () => "general",
}));

vi.mock("@/src/features/rag/services/rag/context-fetcher", () => ({
  fetchContext: async () => ({ context: "", relatedFiles: [] }),
}));

vi.mock("@/src/shared/lib/chat-history", () => ({
  getRecentChatHistoryForContext: async () => [],
}));

import { POST } from "@/app/api/chat/route";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";
const CHAT_ID = VALID_UUID;
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

function post() {
  return POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "general",
        chatId: CHAT_ID,
        messages: [{ role: "user", content: "hello" }],
      }),
    }) as never,
  ) as Promise<Response>;
}

/** Posts a project-scoped turn so the request takes the RAG branch. */
function postProject() {
  return POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "project",
        projectId: PROJECT_ID,
        chatId: CHAT_ID,
        messages: [{ role: "user", content: "hello" }],
      }),
    }) as never,
  ) as Promise<Response>;
}

/** Completes the stream with the given finish reason. */
async function finishStream(finishReason: string, text = "partial") {
  await streamTextOptions.onFinish?.({ text, finishReason });
}

/**
 * Reports a failure through the route's `onError`, as the SDK does for a stream
 * that breaks after the producer already resolved.
 */
async function reportStreamError(error: unknown) {
  await streamOnError?.(error);
}

beforeEach(() => {
  calls.length = 0;
  refunds.length = 0;
  streamTextOptions = {};
  streamTextRuns = 0;
  streamSettled = Promise.resolve();
  streamOnError = undefined;
  mockInsertError = null;
  mockStreamParts = [{ type: "finish" }];
  searchSimilarCodeImpl = async () => [];
});

describe("chat credit accounting", () => {
  it("spends a credit on a turn that completes normally", async () => {
    await post();
    await finishStream("stop");

    expect(calls).toContain("spendCredits");
    expect(refunds).toHaveLength(0);
  });

  it("refunds the credit when the stream errors", async () => {
    await post();
    await finishStream("error");

    expect(refunds).toEqual([1]);
  });

  it("refunds the credit when the stream is aborted", async () => {
    await post();
    await finishStream("aborted");

    expect(refunds).toEqual([1]);
  });

  it("refunds exactly once even if the failure is reported twice", async () => {
    await post();
    await finishStream("aborted");
    await finishStream("error");

    expect(refunds).toEqual([1]);
  });

  it("keeps the credit when an abort is reported after the answer was persisted", async () => {
    // The defect T-096 closed. A turn that finished normally had persisted its
    // assistant row, yet a late abort still reached `onError` with the
    // `refunded` flag still false — the user kept the answer and lost the
    // credit. The charge settles at the end of the successful path, so the
    // later abort finds nothing left to refund.
    await post();
    await finishStream("stop");
    const afterCompletion = calls.filter((c) => c === "insert").length;

    await reportStreamError(new Error("aborted after the answer landed"));
    await finishStream("aborted");

    expect(calls.filter((c) => c === "insert").length).toBe(afterCompletion);
    expect(refunds).toEqual([]);
  });

  it("does not persist a truncated answer", async () => {
    await post();
    const before = calls.filter((c) => c === "insert").length;

    await finishStream("error", "half an ans");

    expect(calls.filter((c) => c === "insert").length).toBe(before);
  });

  it("refunds the credit and answers nothing when project retrieval fails", async () => {
    searchSimilarCodeImpl = async () => {
      throw new Error("vector store unavailable");
    };

    await postProject();
    await streamSettled;

    // The turn is failed rather than degraded: no model call happened, so
    // the user never received an ungrounded "project-scoped" answer.
    expect(streamTextRuns).toBe(0);
    expect(refunds).toEqual([1]);
  });

  it("keeps the credit when a project turn retrieves successfully", async () => {
    await postProject();
    await streamSettled;
    await finishStream("stop");

    expect(streamTextRuns).toBe(1);
    expect(refunds).toHaveLength(0);
  });

  it("refunds the credit when streamText invokes onAbort (e.g. chunk timeout)", async () => {
    await post();
    await streamSettled;
    await streamTextOptions.onAbort?.({
      reason: new DOMException("Chunk timeout of 30000ms exceeded", "TimeoutError"),
    });

    expect(refunds).toEqual([1]);
  });

  it("refunds the credit when persisting the completed assistant message fails", async () => {
    await post();
    await streamSettled;
    mockInsertError = new Error("DB write failed");

    await finishStream("stop", "complete answer");

    expect(refunds).toEqual([1]);
  });
});
