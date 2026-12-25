import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  accountExists: true,
  credits: true,
  insertError: null as unknown,
  chargeError: null as unknown,
  failAssistant: false,
  failTimestamp: false,
  answer: "Complete answer",
  refund: vi.fn(),
  settle: vi.fn(),
  model: vi.fn(),
  writes: [] as Array<{ role?: string; content?: string }>,
  afterSave: null as (() => void) | null,
  afterUserInsert: null as (() => void) | null,
}));
const CHAT_ID = "11111111-1111-4111-8111-111111111111";

function rows(value: unknown[]) {
  const chain: Record<string, unknown> = {
    then: (resolve: (result: unknown[]) => unknown) =>
      Promise.resolve(value).then(resolve),
  };
  for (const method of ["where", "limit", "orderBy", "returning"])
    chain[method] = () => chain;
  return chain;
}

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  return {
    db: {
      select: () => ({
        from: (table: unknown) =>
          rows(
            table === schema.usersTable
              ? state.accountExists
                ? [{ id: "user_1" }]
                : []
              : table === schema.projectChats
                ? [{ userId: "user_1", type: "general", title: "Named chat" }]
                : [],
          ),
      }),
      insert: () => ({
        values: (value: { role?: string; content?: string }) => {
          if (state.insertError) throw state.insertError;
          if (value.role === "assistant" && state.failAssistant)
            throw new Error("private database details");
          state.writes.push(value);
          if (value.role === "user") state.afterUserInsert?.();
          return rows([{ id: CHAT_ID, ...value }]);
        },
      }),
      update: () => ({
        set: () => ({
          where: async () => {
            state.afterSave?.();
            if (state.failTimestamp)
              throw new Error("private timestamp details");
            return [];
          },
        }),
      }),
    },
  };
});
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user_1" }),
}));
vi.mock("@/src/lib/rate-limit", () => ({
  enforceLimits: async () => ({ allowed: true }),
}));
vi.mock("@/src/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/src/lib/credits", () => ({
  CHAT_TURN_COST: 1,
  openCharge: async () => {
    if (state.chargeError) throw state.chargeError;
    if (!state.credits) return null;
    let open = true;
    return {
      settle: () => {
        if (open) {
          open = false;
          state.settle();
        }
      },
      refund: async () => {
        if (open) {
          open = false;
          state.refund();
        }
      },
    };
  },
}));
vi.mock("@ai-sdk/google", () => ({
  createGoogleGenerativeAI: () => () => ({}),
}));
vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    streamText: (options: {
      onFinish: (event: {
        text: string;
        finishReason: string;
      }) => Promise<void>;
    }) => {
      state.model();
      return {
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: "start" });
            controller.enqueue({ type: "text-start", id: "text" });
            controller.enqueue({
              type: "text-delta",
              id: "text",
              text: state.answer,
            });
            controller.enqueue({ type: "text-end", id: "text" });
            await options.onFinish({
              text: state.answer,
              finishReason: "stop",
            });
            controller.enqueue({ type: "finish", finishReason: "stop" });
            controller.close();
          },
        }),
      };
    },
  };
});

import { POST } from "@/app/api/chat/route";
import { chatRouter } from "@/src/features/chat/server/router/chat";
import { createCallerFactory } from "@/src/lib/trpc/init";

function post({
  chatId = CHAT_ID as string | undefined,
  signal,
}: { chatId?: string; signal?: AbortSignal } = {}) {
  return POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-request-id": "w5-request",
      },
      body: JSON.stringify({
        mode: "general",
        chatId: chatId || undefined,
        messages: [{ role: "user", content: "Explain the API" }],
      }),
    }),
  );
}

beforeEach(() => {
  state.accountExists = true;
  state.credits = true;
  state.insertError = null;
  state.chargeError = null;
  state.failAssistant = false;
  state.failTimestamp = false;
  state.answer = "Complete answer";
  state.afterSave = null;
  state.afterUserInsert = null;
  state.writes = [];
  vi.clearAllMocks();
});

describe("fresh-account chat recovery", () => {
  it("returns an actionable 409 for a missing account without writing or invoking the model", async () => {
    state.credits = false;
    state.accountExists = false;
    const response = await post({ chatId: "" });
    expect(response.status).toBe(409);
    expect(response.headers.get("retry-after")).toBe("3");
    expect(await response.json()).toMatchObject({
      code: "account_not_ready",
      error: expect.stringContaining("try again"),
    });
    expect(state.writes).toHaveLength(0);
    expect(state.model).not.toHaveBeenCalled();
  });
  it.each([CHAT_ID, ""])(
    "returns 402 for an existing account with no credits (chat %s)",
    async (chatId) => {
      state.credits = false;
      const response = await post({ chatId });
      expect(response.status).toBe(402);
      expect(await response.json()).toMatchObject({ code: "out_of_credits" });
      expect(state.writes).toHaveLength(0);
    },
  );
  it("maps wrapped account FK errors without leaking database details", async () => {
    state.chargeError = {
      cause: {
        code: "23503",
        constraint: "credit_transactions_user_id_users_id_fk",
        detail: "private user record",
      },
    };
    const response = await post();
    expect(response.status).toBe(409);
    expect(await response.text()).not.toContain("private user record");
  });
  it("gives chat.create the same actionable setup failure before a paid request", async () => {
    state.insertError = {
      cause: { code: "23503", constraint: "project_chats_user_id_users_id_fk" },
    };
    const caller = createCallerFactory(chatRouter)({
      userId: "user_1",
      req: undefined,
      requestId: "w5",
    });
    await expect(caller.create({ type: "general" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: expect.stringContaining("still being set up"),
    });
    expect(state.model).not.toHaveBeenCalled();
  });
});

describe("completed reply persistence over the actual UI stream protocol", () => {
  it("refunds and emits save_failed if the assistant row cannot be saved", async () => {
    state.failAssistant = true;
    const response = await post();
    const stream = await response.text();
    expect(response.headers.get("x-request-id")).toBe("w5-request");
    expect(stream).toContain("save_failed");
    expect(stream).not.toContain("private database details");
    expect(state.refund).toHaveBeenCalledOnce();
    expect(state.settle).not.toHaveBeenCalled();
    expect(state.writes.map((write) => write.role)).toEqual(["user"]);
  });
  it("keeps a durable reply charged when optional timestamp work fails or the client disconnects late", async () => {
    const abort = new AbortController();
    state.failTimestamp = true;
    state.afterSave = () => abort.abort();
    const response = await post({ signal: abort.signal });
    const stream = await response.text();
    expect(stream).not.toContain('"type":"error"');
    expect(state.writes.map((write) => write.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(state.settle).toHaveBeenCalledOnce();
    expect(state.refund).not.toHaveBeenCalled();
  });
  it("refunds an empty successful model response and surfaces an actionable error", async () => {
    state.answer = "  ";
    const response = await post();
    expect(await response.text()).toContain("empty reply");
    expect(state.refund).toHaveBeenCalledOnce();
    expect(state.writes.map((write) => write.role)).toEqual(["user"]);
  });
  it("refunds a user-message write failure before streaming", async () => {
    state.insertError = new Error("private database details");
    const response = await post();
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("private database details");
    expect(state.refund).toHaveBeenCalledOnce();
    expect(state.model).not.toHaveBeenCalled();
  });
  it("does not charge or write for a request already stopped by the client", async () => {
    const abort = new AbortController();
    abort.abort();
    const response = await post({ signal: abort.signal });
    expect(response.status).toBe(499);
    expect(state.refund).not.toHaveBeenCalled();
    expect(state.writes).toHaveLength(0);
  });
  it("refunds a disconnect during setup and never starts the model", async () => {
    const abort = new AbortController();
    state.afterUserInsert = () => abort.abort();
    const response = await post({ signal: abort.signal });
    await response.text();
    expect(state.writes.map((write) => write.role)).toEqual(["user"]);
    expect(state.refund).toHaveBeenCalledOnce();
    expect(state.model).not.toHaveBeenCalled();
  });
});
