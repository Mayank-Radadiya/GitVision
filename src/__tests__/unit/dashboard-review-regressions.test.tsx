import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const executeMock = vi.fn();
const invalidateDashboardMock = vi.fn();

vi.mock("@/db", () => ({
  db: {
    execute: (...args: unknown[]) => executeMock(...args),
  },
}));

vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      project: {
        getDashboardData: {
          invalidate: invalidateDashboardMock,
        },
      },
    }),
  },
}));

import { CLAIM_COOLDOWN_MS, getCreditClaimStatus } from "@/src/lib/credits";
import { useIndexingProgressStreams } from "@/features/dashboard/components/project-list/use-indexing-progress";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  url: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  close() {
    this.closed = true;
  }
}

beforeEach(() => {
  executeMock.mockReset();
  invalidateDashboardMock.mockReset();
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("getCreditClaimStatus UTC timestamp normalization", () => {
  it("treats neon-http timestamp without time zone strings as UTC", async () => {
    vi.useFakeTimers();
    const nowUtc = new Date("2026-12-22T12:00:00.000Z");
    vi.setSystemTime(nowUtc);

    // 2 hours ago in UTC, returned WITHOUT timezone suffix as neon-http does
    // for Postgres `timestamp without time zone` columns.
    executeMock.mockResolvedValue({
      rows: [
        {
          balance: 60,
          last_claimed_at: "2026-12-22 10:00:00.000000",
        },
      ],
    });

    const status = await getCreditClaimStatus("user_1");
    expect(status.lastClaimedAt?.toISOString()).toBe("2026-12-22T10:00:00.000Z");
    expect(status.nextClaimAt?.getTime()).toBe(
      Date.parse("2026-12-22T10:00:00.000Z") + CLAIM_COOLDOWN_MS,
    );
    expect(status.canClaim).toBe(false);
  });
});

describe("useIndexingProgressStreams re-sync lifecycle", () => {
  it("prunes stale live state after terminal refetch and invalidates again on a second run", () => {
    const { result, rerender } = renderHook(
      ({ projects }) => useIndexingProgressStreams(projects),
      {
        initialProps: {
          projects: [{ id: "p1", embeddingStatus: "processing" }],
        },
      },
    );

    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => {
      FakeEventSource.instances[0]!.emit({
        status: "completed",
        phase: "completed",
        percentage: 100,
        indexedFileCount: 50,
        totalFileCount: 50,
        error: null,
      });
    });

    expect(invalidateDashboardMock).toHaveBeenCalledTimes(1);
    expect(result.current.p1?.status).toBe("completed");
    expect(FakeEventSource.instances[0]!.closed).toBe(true);

    // Server refetch delivers terminal status -> stale live entry must be pruned.
    rerender({
      projects: [{ id: "p1", embeddingStatus: "completed" }],
    });
    expect(result.current.p1).toBeUndefined();

    // User triggers Re-sync -> second run opens a fresh SSE stream and MUST invalidate again.
    rerender({
      projects: [{ id: "p1", embeddingStatus: "processing" }],
    });
    expect(FakeEventSource.instances).toHaveLength(2);
    act(() => {
      FakeEventSource.instances[1]!.emit({
        status: "completed",
        phase: "completed",
        percentage: 100,
        indexedFileCount: 60,
        totalFileCount: 60,
        error: null,
      });
    });
    expect(invalidateDashboardMock).toHaveBeenCalledTimes(2);
  });
});
