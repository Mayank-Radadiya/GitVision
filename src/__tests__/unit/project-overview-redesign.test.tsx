import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiIntelligenceStrip } from "@/features/projects/components/project-view/overview/ai-intelligence-strip";
import { ActivityPanel } from "@/features/projects/components/project-view/overview/activity-panel";
import { ReadinessPanel } from "@/features/projects/components/project-view/overview/readiness-panel";
import { TopContributors } from "@/features/projects/components/project-view/overview/top-contributors";
import { Composition } from "@/features/projects/components/project-view/overview/composition";
import { useProjectActionController } from "@/features/projects/components/project-view/project-actions";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  invalidate: vi.fn(),
  chat: vi.fn(),
  sync: vi.fn(),
  remove: vi.fn(),
  chatOptions: {} as {
    onSuccess: (data: { id: string }) => void;
    onError: (err: { message: string }) => void;
    onSettled: () => void;
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, refresh: h.refresh }),
}));
vi.mock("react-hot-toast", () => ({
  default: { success: h.success, error: h.error },
}));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      project: {
        getDetails: { invalidate: h.invalidate },
        getAll: { invalidate: h.invalidate },
        getDashboardData: { invalidate: h.invalidate },
      },
    }),
    project: {
      delete: { useMutation: () => ({ mutate: h.remove, isPending: false }) },
      resync: { useMutation: () => ({ mutate: h.sync, isPending: false }) },
    },
    chat: {
      create: {
        useMutation: (opts: typeof h.chatOptions) => {
          h.chatOptions = opts;
          return { mutate: h.chat, isPending: false };
        },
      },
    },
  },
}));

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  );
}

describe("overview redesign modules", () => {
  it("routes quick-action prompt chips into prefilled project chat URLs", () => {
    const onAskAIWithPrompt = vi.fn();
    render(
      <AiIntelligenceStrip
        embeddingStatus="completed"
        indexedFileCount={1}
        totalFileCount={1}
        totalFiles={1}
        chunks={12}
        tokens={4800}
        languages={[
          { name: "Solidity", color: "#AA6746", size: 1200, percentage: 100 },
        ]}
        onAskAIWithPrompt={onAskAIWithPrompt}
      />,
    );

    expect(screen.getByText("1 / 1 file indexed")).toBeVisible();
    expect(screen.getByText("100%")).toBeVisible();
    fireEvent.click(screen.getByText("Index details"));
    expect(screen.getByText(/12 chunks/)).toBeVisible();
    expect(screen.getByText(/4\.8K tokens/)).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Explain repo architecture" }),
    );
    expect(onAskAIWithPrompt).toHaveBeenCalledWith(
      "Explain the high-level architecture of this Solidity repository.",
    );
  });

  it("disables quick prompt chips when the index is not searchable", () => {
    render(
      <AiIntelligenceStrip
        embeddingStatus="failed"
        indexedFileCount={0}
        totalFileCount={4}
        totalFiles={4}
        languages={[]}
        onSync={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Summarize key files" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Retry file sync" }),
    ).toBeEnabled();
    expect(screen.queryByText("Skipped")).not.toBeInTheDocument();
    expect(screen.getByText("Not indexed")).toBeVisible();
  });

  it("does not label in-flight processing files as skipped and clarifies partial considered subsets", () => {
    const { rerender } = render(
      <AiIntelligenceStrip
        embeddingStatus="processing"
        indexedFileCount={180}
        totalFileCount={400}
        totalFiles={428}
        embeddingProgress={42}
        languages={[]}
      />,
    );

    expect(screen.queryByText("Skipped")).not.toBeInTheDocument();
    expect(screen.getByText("Remaining")).toBeVisible();
    expect(screen.getByText("Run progress")).toBeVisible();

    rerender(
      <AiIntelligenceStrip
        embeddingStatus="partial"
        indexedFileCount={384}
        totalFileCount={400}
        totalFiles={428}
        languages={[]}
      />,
    );

    expect(screen.getByText(/384 \/ 428 files indexed/)).toBeVisible();
    expect(screen.getByText(/400 considered/)).toBeVisible();
    expect(screen.getByText("Skipped")).toBeVisible();
  });

  it("shows a clean empty state without a blurred chart behind it on quiet windows", () => {
    const onWindowChange = vi.fn();
    const onRefresh = vi.fn();
    const onOpenCommits = vi.fn();
    const { container } = render(
      <ActivityPanel
        series={[
          { date: "2026-10-01", commits: 0 },
          { date: "2026-10-02", commits: 0 },
        ]}
        prior={[
          { date: "2026-09-29", commits: 0 },
          { date: "2026-09-30", commits: 0 },
        ]}
        summary={{ commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 }}
        days={30}
        onWindowChange={onWindowChange}
        onRefresh={onRefresh}
        onOpenCommits={onOpenCommits}
      />,
    );

    expect(
      screen.getByText("No commits recorded in the last 30 days"),
    ).toBeVisible();
    expect(container.querySelector("svg[role='img']")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Switch to 90d" }));
    expect(onWindowChange).toHaveBeenCalledWith(90);
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh project insights" }),
    );
    expect(onRefresh).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "View commits" }));
    expect(onOpenCommits).toHaveBeenCalledOnce();
  });

  it("shows exact prior commit count when current window is empty and handles empty series", () => {
    render(
      <ActivityPanel
        series={[]}
        summary={{ commitsInWindow: 0, priorWindowCommits: 5, activeDays: 0 }}
        days={30}
        onWindowChange={vi.fn()}
      />,
    );

    expect(
      screen.getByText("No commits recorded in the last 30 days"),
    ).toBeVisible();
    expect(
      screen.getByText(/5 commits landed in the previous 30 days/),
    ).toBeVisible();
  });

  it("shows snapshot metadata and calm zero-backlog summary without duplicating index ratio or languages", () => {
    const onNavigate = vi.fn();
    render(
      <ReadinessPanel
        work={{
          openIssues: 0,
          closedIssues: 2,
          openPullRequests: 0,
          mergedPullRequests: 4,
          medianOpenAgeDays: null,
        }}
        star={3}
        forks={1}
        totalBranches={1}
        totalContributors={1}
        lastActivityAt="2026-12-01T00:00:00.000Z"
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getAllByText("None open")).toHaveLength(2);
    expect(screen.queryByText("No open work")).not.toBeInTheDocument();
    expect(screen.getByText("Last commit")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Issues: None open/ }));
    expect(onNavigate).toHaveBeenCalledWith("issues");
    fireEvent.click(
      screen.getByRole("button", { name: /Pull requests: None open/ }),
    );
    expect(onNavigate).toHaveBeenCalledWith("pull-requests");
  });

  it("mentions all-time contributor count when the selected window has zero commits", () => {
    const onOpenTeam = vi.fn();
    render(
      <TopContributors
        contributors={[]}
        totalCommitsInWindow={0}
        totalContributors={1}
        windowLabel="the last 30 days"
        onOpenTeam={onOpenTeam}
      />,
    );

    expect(screen.getByText(/1 contributor all time/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "View contributors" }));
    expect(onOpenTeam).toHaveBeenCalledOnce();
  });

  it("uses singular grammar for a single stored file in composition", () => {
    render(
      <Composition
        languages={[
          { name: "Solidity", color: "#AA6746", size: 1200, percentage: 100 },
        ]}
        fileCounts={[{ language: "Solidity", files: 1 }]}
      />,
    );

    expect(screen.getByText("1 file")).toBeVisible();
    expect(screen.queryByText("1 files")).not.toBeInTheDocument();
  });

  it("keeps the action controller object reference stable across unchanged rerenders", () => {
    const { result, rerender } = renderHook(
      ({ status }: { status: string }) =>
        useProjectActionController("project-1", status),
      { wrapper, initialProps: { status: "completed" } },
    );
    const first = result.current;
    rerender({ status: "completed" });
    expect(result.current).toBe(first);
  });

  it("queues file sync and opens Ask AI without a prefilled question", () => {
    const { result } = renderHook(
      () => useProjectActionController("project-1", "completed"),
      { wrapper },
    );

    act(() => result.current.syncProject());
    expect(h.sync).toHaveBeenCalledExactlyOnceWith({ projectId: "project-1" });
    act(() => result.current.askAI());
    expect(h.chat).toHaveBeenCalledExactlyOnceWith({
      type: "project",
      projectId: "project-1",
    });
    act(() => h.chatOptions.onSuccess({ id: "chat-99" }));
    expect(h.push).toHaveBeenCalledWith("/chat/chat-99");
  });

  it("appends ?q= when askAIWithPrompt navigates to a newly created project chat", () => {
    const { result } = renderHook(
      () => useProjectActionController("project-1", "completed"),
      { wrapper },
    );

    act(() => {
      result.current.askAIWithPrompt("Trace entry points");
    });
    expect(h.chat).toHaveBeenCalledExactlyOnceWith({
      type: "project",
      projectId: "project-1",
    });
    act(() => h.chatOptions.onSuccess({ id: "chat-99" }));
    expect(h.push).toHaveBeenCalledWith(
      "/chat/chat-99?q=Trace%20entry%20points",
    );
  });
});
