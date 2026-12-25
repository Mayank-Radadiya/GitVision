import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invalidate } = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: { useUtils: () => ({ project: { getDashboardData: { invalidate } } }) },
}));

import { useIndexingProgressStreams } from "@/src/features/dashboard/components/project-list/use-indexing-progress";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  message(status = "processing", percentage = 40) {
    this.onmessage?.({
      data: JSON.stringify({
        status,
        percentage,
        indexedFileCount: 2,
        totalFileCount: 5,
      }),
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
  FakeEventSource.instances = [];
  invalidate.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const active = [{ id: "p1", embeddingStatus: "processing" }];
const latest = () => FakeEventSource.instances.at(-1)!;

describe("indexing stream recovery", () => {
  it("reconnects after expiry and accepts live progress on the new socket", () => {
    const { result, unmount } = renderHook(() =>
      useIndexingProgressStreams(active),
    );
    act(() => latest().message());
    act(() => latest().onerror?.());
    expect(latest().close).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(999));
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeEventSource.instances).toHaveLength(2);
    act(() => latest().message("processing", 80));
    expect(result.current.p1.percentage).toBe(80);
    unmount();
  });

  it("backs off repeated failures to a 30-second ceiling", () => {
    const { unmount } = renderHook(() => useIndexingProgressStreams(active));
    for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      const count = FakeEventSource.instances.length;
      act(() => latest().onerror?.());
      act(() => vi.advanceTimersByTime(delay - 1));
      expect(FakeEventSource.instances).toHaveLength(count);
      act(() => vi.advanceTimersByTime(1));
      expect(FakeEventSource.instances).toHaveLength(count + 1);
    }
    unmount();
  });

  it("stops reconnecting at a terminal payload and invalidates once", () => {
    const { unmount } = renderHook(() => useIndexingProgressStreams(active));
    act(() => latest().message("completed", 100));
    act(() => latest().message("completed", 100));
    act(() => latest().onerror?.());
    act(() => vi.advanceTimersByTime(60_000));
    expect(invalidate).toHaveBeenCalledOnce();
    expect(FakeEventSource.instances).toHaveLength(1);
    unmount();
  });

  it("cancels scheduled reconnects when the project leaves the active set", () => {
    const { rerender, unmount } = renderHook(
      ({ projects }) => useIndexingProgressStreams(projects),
      {
        initialProps: { projects: active },
      },
    );
    act(() => latest().onerror?.());
    rerender({ projects: [{ id: "p1", embeddingStatus: "completed" }] });
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeEventSource.instances).toHaveLength(1);
    unmount();
  });

  it("caps concurrent connections and cleans up every pending retry on unmount", () => {
    const { unmount } = renderHook(() =>
      useIndexingProgressStreams(
        Array.from({ length: 8 }, (_, i) => ({
          id: `p${i}`,
          embeddingStatus: "processing",
        })),
      ),
    );
    expect(FakeEventSource.instances).toHaveLength(3);
    act(() =>
      FakeEventSource.instances.forEach((source) => source.onerror?.()),
    );
    unmount();
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeEventSource.instances).toHaveLength(3);
  });
});
