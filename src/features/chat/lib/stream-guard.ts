/**
 * Guards an AI SDK `streamText().stream` before it is passed to
 * `toUIMessageStream`, closing the gap where server-side aborts (such as
 * `timeout.chunkMs`, `timeout.firstChunkMs`, or `timeout.totalMs`) and
 * abrupt EOFs bypass both `onError` and `onFinish`.
 *
 * Without this guard:
 *   1. `streamText` emits `{ type: "abort", reason }` and closes the stream.
 *   2. `toUIMessageStream` forwards the `abort` chunk verbatim without invoking
 *      `onError`, so the caller's credit is never refunded.
 *   3. `useChat`'s `processUIMessageStream` ignores `abort` chunks, leaving a
 *      truncated half-sentence on screen with no error banner.
 */

export interface GuardedStreamPart {
  type: string;
  reason?: string;
  error?: unknown;
}

export interface GuardModelStreamOptions {
  /** Signal tied to the client HTTP request (true = user/client aborted). */
  requestSignal: AbortSignal;
  /** Idempotent refund callback; awaited before emitting any terminal error. */
  onRefund: () => Promise<void>;
  /** Optional accessor for the original non-serialized abort reason object. */
  getAbortReason?: () => unknown;
}

export function guardModelStream<T extends GuardedStreamPart>(
  stream: ReadableStream<T>,
  { requestSignal, onRefund, getAbortReason }: GuardModelStreamOptions,
): ReadableStream<T | { type: "error"; error: unknown }> {
  let sawTerminalEvent = false;

  const guarded = stream.pipeThrough(
    new TransformStream<T, T | { type: "error"; error: unknown }>({
      async transform(part, controller) {
        if (part.type === "finish") {
          sawTerminalEvent = true;
          controller.enqueue(part);
          return;
        }

        if (part.type === "error") {
          sawTerminalEvent = true;
          await onRefund();
          controller.enqueue(part);
          return;
        }

        if (part.type === "abort") {
          sawTerminalEvent = true;
          await onRefund();

          if (requestSignal.aborted) {
            controller.enqueue(part);
            return;
          }

          // Server-initiated abort (e.g. chunk/firstChunk/total timeout): turn
          // it into an error part so `toUIMessageStream`'s `onError` formats a
          // retryable error card instead of silently freezing partial text.
          const abortReason =
            getAbortReason?.() ??
            (part.reason
              ? new Error(part.reason)
              : new DOMException(
                  "Stream aborted before completion",
                  "TimeoutError",
                ));
          controller.enqueue({ type: "error", error: abortReason });
          return;
        }

        controller.enqueue(part);
      },
      async flush(controller) {
        if (sawTerminalEvent) return;
        await onRefund();
        if (!requestSignal.aborted) {
          controller.enqueue({
            type: "error",
            error: new Error("Stream ended unexpectedly before completion"),
          });
        }
      },
    }),
  );

  // TransformStream.flush is skipped when the source rejects or the reader
  // cancels. Cover both terminal paths as well as ordinary EOF above.
  const reader = guarded.getReader();
  let cancelled = false;
  return new ReadableStream({
    async pull(controller) {
      try {
        const next = await reader.read();
        if (cancelled) return;
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        await onRefund();
        if (cancelled) return;
        if (!requestSignal.aborted)
          controller.enqueue({ type: "error", error });
        controller.close();
      }
    },
    async cancel(reason) {
      cancelled = true;
      await onRefund();
      await reader.cancel(reason);
    },
  });
}
