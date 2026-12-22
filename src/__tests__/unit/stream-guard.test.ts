import { describe, expect, it } from "vitest";
import { toUIMessageStream, type TextStreamPart, type ToolSet } from "ai";
import { guardModelStream } from "@/src/features/chat/lib/stream-guard";
import { categorizeModelError } from "@/src/shared/lib/chat-errors";

async function collect<T>(stream: ReadableStream<T>): Promise<T[]> {
  const reader = stream.getReader();
  const out: T[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(value);
  }
  return out;
}

describe("guardModelStream", () => {
  it("passes through all chunks without refunding on a normal finish", async () => {
    let refunds = 0;
    const ac = new AbortController();
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "start" });
        controller.enqueue({ type: "text-delta", text: "hello" });
        controller.enqueue({ type: "finish", finishReason: "stop" });
        controller.close();
      },
    });

    const out = await collect(
      guardModelStream(source, {
        requestSignal: ac.signal,
        onRefund: async () => {
          refunds += 1;
        },
      }),
    );

    expect(out.map((p) => p.type)).toEqual(["start", "text-delta", "finish"]);
    expect(refunds).toBe(0);
  });

  it("awaits refund before emitting a provider error chunk", async () => {
    const events: string[] = [];
    const ac = new AbortController();
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "error", error: new Error("upstream 500") });
        controller.close();
      },
    });

    const guarded = guardModelStream(source, {
      requestSignal: ac.signal,
      onRefund: async () => {
        await Promise.resolve();
        events.push("refund");
      },
    });

    const reader = guarded.getReader();
    const first = await reader.read();
    events.push(`chunk:${first.value?.type}`);
    await reader.read();

    expect(events).toEqual(["refund", "chunk:error"]);
  });

  it("refunds and converts a server-side abort (e.g. chunk timeout) into an error chunk", async () => {
    let refunds = 0;
    const ac = new AbortController();
    const timeoutError = new DOMException(
      "Chunk timeout of 30000ms exceeded",
      "TimeoutError",
    );
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "text-delta", text: "partial" });
        controller.enqueue({
          type: "abort",
          reason: "TimeoutError: Chunk timeout of 30000ms exceeded",
        });
        controller.close();
      },
    });

    const out = await collect(
      guardModelStream(source, {
        requestSignal: ac.signal,
        onRefund: async () => {
          refunds += 1;
        },
        getAbortReason: () => timeoutError,
      }),
    );

    expect(refunds).toBe(1);
    expect(out[1]).toEqual({ type: "error", error: timeoutError });
  });

  it("refunds and preserves abort when the client request signal is aborted", async () => {
    let refunds = 0;
    const ac = new AbortController();
    ac.abort();
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "abort", reason: "AbortError: cancelled" });
        controller.close();
      },
    });

    const out = await collect(
      guardModelStream(source, {
        requestSignal: ac.signal,
        onRefund: async () => {
          refunds += 1;
        },
      }),
    );

    expect(refunds).toBe(1);
    expect(out).toEqual([{ type: "abort", reason: "AbortError: cancelled" }]);
  });

  it("refunds and emits an error on abrupt EOF without a terminal chunk", async () => {
    let refunds = 0;
    const ac = new AbortController();
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "text-delta", text: "half" });
        controller.close();
      },
    });

    const out = await collect(
      guardModelStream(source, {
        requestSignal: ac.signal,
        onRefund: async () => {
          refunds += 1;
        },
      }),
    );

    expect(refunds).toBe(1);
    expect(out[1]?.type).toBe("error");
  });

  it("integrates with toUIMessageStream so server timeouts reach useChat as structured timeout errors", async () => {
    let refunds = 0;
    const ac = new AbortController();
    const timeoutError = new DOMException(
      "Chunk timeout of 30000ms exceeded",
      "TimeoutError",
    );
    const source = new ReadableStream<TextStreamPart<ToolSet>>({
      start(controller) {
        controller.enqueue({ type: "start" });
        controller.enqueue({ type: "text-start", id: "0" });
        controller.enqueue({ type: "text-delta", id: "0", text: "modern full" });
        controller.enqueue({
          type: "abort",
          reason: "TimeoutError: Chunk timeout of 30000ms exceeded",
        });
        controller.close();
      },
    });

    const guarded = guardModelStream(source, {
      requestSignal: ac.signal,
      onRefund: async () => {
        refunds += 1;
      },
      getAbortReason: () => timeoutError,
    });

    const uiChunks = await collect(
      toUIMessageStream({
        stream: guarded as ReadableStream<TextStreamPart<ToolSet>>,
        onError: (err) => JSON.stringify(categorizeModelError(err)),
      }),
    );

    expect(refunds).toBe(1);
    const errorChunk = uiChunks.find((c) => c.type === "error");
    expect(errorChunk).toBeDefined();
    expect(JSON.parse((errorChunk as { errorText: string }).errorText)).toMatchObject({
      code: "timeout",
    });
  });
});

describe("categorizeModelError timeout strings", () => {
  it("classifies serialized TimeoutError strings as timeout", () => {
    expect(
      categorizeModelError(
        new Error("TimeoutError: Chunk timeout of 30000ms exceeded"),
      ),
    ).toMatchObject({ code: "timeout" });

    expect(
      categorizeModelError("TimeoutError: First chunk timeout exceeded"),
    ).toMatchObject({ code: "timeout" });
  });
});
