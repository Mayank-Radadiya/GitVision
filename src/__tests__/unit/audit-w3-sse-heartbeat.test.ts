import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let row: Record<string, unknown>;
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user1" }),
}));
vi.mock("@/src/lib/guards", () => ({
  assertProjectOwnership: vi.fn(),
  ProjectAccessError: class extends Error {},
}));
vi.mock("@/src/lib/rate-limit", () => ({
  enforceLimits: async () => ({ allowed: true }),
}));
vi.mock("@/db", () => {
  const query = {
    from: () => query,
    where: () => query,
    limit: async () => [row],
  };
  return { db: { select: () => query } };
});
import { GET } from "@/app/api/embeddings/progress/route";

beforeEach(() => {
  vi.useFakeTimers();
  row = {
    status: "processing",
    percentage: 40,
    indexedFileCount: 2,
    totalFileCount: 5,
    error: null,
  };
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
async function open() {
  const res = await GET(
    new Request(
      "http://localhost/api/embeddings/progress?projectId=11111111-1111-4111-8111-111111111111",
    ),
  );
  return res.body!.getReader();
}
const decode = (value: Uint8Array | undefined) =>
  new TextDecoder().decode(value);

describe("SSE idle heartbeats", () => {
  it("sends a ping every 15 seconds while successful DB reads return identical payloads", async () => {
    const reader = await open();
    expect(decode((await reader.read()).value)).toContain('"percentage":40');
    for (let i = 0; i < 3; i++) {
      let received = false;
      const next = reader.read().then((frame) => {
        received = true;
        return frame;
      });
      await vi.advanceTimersByTimeAsync(14_999);
      expect(received).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(decode((await next).value)).toBe(": ping\n\n");
    }
    await reader.cancel();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restarts the heartbeat interval only after sending a changed payload", async () => {
    const reader = await open();
    await reader.read();
    await vi.advanceTimersByTimeAsync(12_000);
    row = { ...row, percentage: 60 };
    await vi.advanceTimersByTimeAsync(1_500);
    expect(decode((await reader.read()).value)).toContain('"percentage":60');
    let received = false;
    const next = reader.read().then((frame) => {
      received = true;
      return frame;
    });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(received).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(decode((await next).value)).toBe(": ping\n\n");
    await reader.cancel();
  });

  it("closes after five minutes and clears all polling timers", async () => {
    const reader = await open();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    while (!(await reader.read()).done) {
      /* Drain queued data and heartbeat frames. */
    }
    expect(vi.getTimerCount()).toBe(0);
  });
});
