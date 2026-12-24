import { StrictMode, type ReactNode } from "react";
import { act, renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOverview } from "@/features/projects/hooks/use-overview";
import type { WorkspaceSeed } from "@/features/projects/types/overview.types";
import {
  activityBounds,
  buildActivity,
} from "@/features/projects/server/overview-logic";
import { props, shell, coverage, snapshot } from "./overview-fixture";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } },
  });
  const seed: WorkspaceSeed = {
    shell: { ...shell, asOf: new Date().toISOString() },
    scope: "owner",
    days: 30,
    streams: {
      activity: Promise.resolve({ ok: true, data: props.activity.data! }),
      coverage: Promise.resolve({ ok: true, data: coverage }),
      snapshot: Promise.resolve({ ok: true, data: snapshot }),
      backlog: Promise.resolve({ ok: true, data: props.backlog.data! }),
    },
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </StrictMode>
  );
  const hook = renderHook(
    ({ days, active }: { days: 7 | 30 | 90; active: boolean }) =>
      useOverview(seed, days, active),
    { initialProps: { days: 30, active: true }, wrapper },
  );
  return { ...hook, client, seed };
}
describe("overview request lifecycle", () => {
  it("shares streamed results in Strict Mode and cancels superseded fetches", async () => {
    const read = vi.fn(
      (_url: string, _options: RequestInit) => new Promise<Response>(() => {}),
    );
    vi.stubGlobal("fetch", read);
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.activity.data?.days).toBe(30));
    expect(read).not.toHaveBeenCalled();
    rerender({ days: 90, active: true });
    expect(read.mock.calls[0][0]).toContain("range=90d");
    const signal = read.mock.calls[0][1].signal;
    expect(result.current.activity.data?.days).toBe(30);
    const week = buildActivity(
      7,
      activityBounds(7, new Date()),
      [],
      1,
      1,
      null,
    );
    read.mockResolvedValueOnce(Response.json(week));
    rerender({ days: 7, active: true });
    expect(signal?.aborted).toBe(true);
    await waitFor(() => expect(result.current.activity.data?.days).toBe(7));
    rerender({ days: 30, active: true });
    expect(result.current.activity.data?.days).toBe(30);
    rerender({ days: 30, active: false });
    rerender({ days: 7, active: true });
    expect(result.current.activity.data?.days).toBe(7);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("locks refresh and retains good data on a failed background read", async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(coverage));
    vi.stubGlobal("fetch", read);
    const { result } = setup();
    await waitFor(() => expect(result.current.coverage.data).toBeDefined());
    act(() => {
      result.current.coverage.retry();
      result.current.coverage.retry();
    });
    await waitFor(() => expect(result.current.coverage.failed).toBe(true));
    expect(result.current.coverage.data).toEqual(coverage);
    expect(result.current.backlog.failed).toBe(false);
    expect(read).toHaveBeenCalledTimes(1);
    act(() => result.current.coverage.retry());
    await waitFor(() => expect(result.current.coverage.failed).toBe(false));
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("polls the queued shell, then refreshes only this project's sections on a new sync version", async () => {
    const { result, seed, client } = setup();
    await waitFor(() => expect(result.current.coverage.data).toBeDefined());
    const unrelated = [
      "overview",
      { input: { projectId: "other" } },
      "coverage",
    ];
    client.setQueryData(unrelated, coverage);
    const read = vi.fn(async (url: string) => {
      const section = new URL(url, "https://example.test").searchParams.get(
        "section",
      );
      if (section === "shell")
        return Response.json({ ...seed.shell, syncStatus: "queued" });
      if (section === "snapshot") return Response.json(snapshot);
      if (section === "backlog") return Response.json(props.backlog.data);
      if (section === "activity") return Response.json(props.activity.data);
      return Response.json(coverage);
    });
    vi.stubGlobal("fetch", read);
    act(() => result.current.onQueued());
    await waitFor(() => expect(result.current.busy).toBe(true));
    expect(read).toHaveBeenCalledTimes(1);
    read.mockResolvedValueOnce(
      Response.json({ ...seed.shell, syncVersion: "new" }),
    );
    act(() => result.current.retryStatus());
    await waitFor(() => expect(result.current.shell.syncVersion).toBe("new"));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(6));
    expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
  });
});
