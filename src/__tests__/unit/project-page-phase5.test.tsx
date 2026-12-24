// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewDashboard } from "@/features/projects/components/project-view/overview";
import { ActivityPanel } from "@/features/projects/components/project-view/overview/activity-panel";
import AskOutlinePanel from "@/features/projects/components/project-view/code-viewer/ask-outline-panel";
import CommandPalette from "@/features/projects/components/project-view/code-viewer/command-palette";
import ReadmeOverview from "@/features/projects/components/project-view/code-viewer/readme-overview";
import CodeViewer from "@/features/projects/components/project-view/code-viewer";
import { DashboardShell } from "@/features/dashboard/components/dashboard-shell";
import {
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_WIDTH_EXPANDED,
} from "@/features/dashboard/components/sidebar/sidebar.constants";
import {
  safeExternalUrl,
  safeGitHubBlobUrl,
  safeMarkdownHref,
  safeRepoPathUrl,
} from "@/shared/lib/url";
import type { FileEntry } from "@/features/projects/components/project-view/code-viewer/utils";

const h = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  sendMessage: vi.fn(),
  stop: vi.fn(),
  setMessages: vi.fn(),
  resyncMutate: vi.fn(),
  creditsRemaining: 12 as number | null,
  filesData: {
    files: [] as FileEntry[],
    project: {
      projectName: "Phase5Repo",
      githubUrl: "https://github.com/acme/phase5",
      status: "completed",
      progress: 100,
      repoFileCount: 1,
      estimatedTokens: 500,
      totalBranches: 2,
      syncStatus: "ready",
      lastSyncedAt: "2026-04-01T00:00:00.000Z",
      lastSyncError: null as string | null,
      embeddingError: null as string | null,
      briefing: null,
    },
  },
  contentById: new Map<
    string,
    {
      content: string;
      lines: number;
      bytes: number;
      isBinary: boolean;
      isTruncated: boolean;
      maxLineLength: number;
    }
  >(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => h.searchParams,
  useRouter: () => ({ replace: h.replace, push: h.push }),
}));

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: [],
    sendMessage: h.sendMessage,
    stop: h.stop,
    status: "ready",
    setMessages: h.setMessages,
  }),
}));

vi.mock("ai", () => ({
  DefaultChatTransport: class {
    constructor(public config: unknown) {}
  },
}));

vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    project: {
      getCredits: {
        useQuery: () => ({ data: h.creditsRemaining, refetch: vi.fn() }),
      },
    },
  },
}));

vi.mock("@/features/projects/hooks/use-project", () => ({
  useIndexedProjectFiles: () => ({
    data: h.filesData,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useFileContentMeta: (_projectId: string, fileId?: string) => ({
    data: fileId ? h.contentById.get(fileId) : undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useResyncProject: () => ({
    mutate: h.resyncMutate,
    isPending: false,
  }),
}));

vi.mock("@/features/dashboard/components/sidebar/sidebar", () => ({
  default: ({ isCollapsed }: { isCollapsed: boolean }) => (
    <div data-testid="mock-sidebar" data-collapsed={String(isCollapsed)} />
  ),
}));

vi.mock("@/features/dashboard/components/command-palette", () => ({
  CommandPalette: () => null,
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 22,
    getVirtualItems: () =>
      Array.from({ length: Math.min(count, 10) }, (_, index) => ({
        key: index,
        index,
        start: index * 22,
        size: 22,
      })),
    scrollToIndex: vi.fn(),
    measureElement: vi.fn(),
  }),
}));

vi.mock("@/features/projects/components/project-view/code-viewer/highlight", () => ({
  escapeHtml: (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  getCachedHighlight: () => undefined,
  getHighlightCacheKey: (t: string, l: string, c: string) => `${t}:${l}:${c.length}`,
  highlightCode: async (content: string) =>
    `<pre class="shiki"><code>${content}</code></pre>`,
  isHighlighterReady: () => true,
  getResolvedShikiTheme: (mode?: string) =>
    mode === "light" ? "github-light" : "github-dark",
}));

function setViewport(isDesktop: boolean) {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: isDesktop ? 1280 : 375,
  });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("min-width: 1024px") ? isDesktop : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.searchParams = new URLSearchParams();
  h.creditsRemaining = 12;
  h.contentById.clear();
  h.filesData = {
    files: [],
    project: {
      projectName: "Phase5Repo",
      githubUrl: "https://github.com/acme/phase5",
      status: "completed",
      progress: 100,
      repoFileCount: 1,
      estimatedTokens: 500,
      totalBranches: 2,
      syncStatus: "ready",
      lastSyncedAt: "2026-04-01T00:00:00.000Z",
      lastSyncError: null,
      embeddingError: null,
      briefing: null,
    },
  };
  setViewport(true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = vi.fn();
  }
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("Phase 5 — URL protocol & markdown security helpers", () => {
  it("allows http/https URLs and rejects javascript/data/vbscript schemes", () => {
    expect(safeExternalUrl("https://github.com/acme/repo.git", { stripGitSuffix: true })).toBe(
      "https://github.com/acme/repo",
    );
    expect(safeExternalUrl("https://github.com/acme/repo.git/", { stripGitSuffix: true })).toBe(
      "https://github.com/acme/repo",
    );
    expect(safeExternalUrl("http://example.com/repo")).toBe("http://example.com/repo");
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalUrl("vbscript:msgbox(1)")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });

  it("builds encoded GitHub blob and repo path URLs only for safe bases", () => {
    expect(safeGitHubBlobUrl("https://github.com/acme/repo.git", "/src/My File.sol")).toBe(
      "https://github.com/acme/repo/blob/HEAD/src/My%20File.sol",
    );
    expect(safeGitHubBlobUrl("https://github.com/acme/repo.git/?tab=readme#top", "/src/a.sol")).toBe(
      "https://github.com/acme/repo/blob/HEAD/src/a.sol",
    );
    expect(safeGitHubBlobUrl("javascript:alert(1)", "/src/a.sol")).toBeNull();
    expect(safeRepoPathUrl("https://github.com/acme/repo", "commit", "abc 123")).toBe(
      "https://github.com/acme/repo/commit/abc%20123",
    );
    expect(safeRepoPathUrl("https://github.com/acme/repo?ref=main#h", "issues", 1)).toBe(
      "https://github.com/acme/repo/issues/1",
    );
    expect(safeRepoPathUrl("data:text/plain,hi", "issues", 1)).toBeNull();
  });

  it("validates markdown hrefs while keeping safe relative links", () => {
    expect(safeMarkdownHref("#overview")).toBe("#overview");
    expect(safeMarkdownHref("/dashboard")).toBe("/dashboard");
    expect(safeMarkdownHref("https://docs.example.com")).toBe("https://docs.example.com");
    expect(safeMarkdownHref("//evil.example.com")).toBeUndefined();
    expect(safeMarkdownHref("/\\evil.example.com")).toBeUndefined();
    expect(safeMarkdownHref("javascript:alert(1)")).toBeUndefined();
    expect(safeMarkdownHref("data:text/html,hi")).toBeUndefined();
  });
});

describe("Phase 5 — required repository states", () => {
  it("1-file repo: auto-opens the single file, renders singular '1 file', and shows 1/1 coverage on Overview", async () => {
    h.filesData.files = [
      {
        id: "f-1",
        path: "/contracts/Vault.sol",
        language: "solidity",
        lines: 20,
        bytes: 420,
        chunkCount: 2,
        tokenCount: 150,
        indexState: "indexed",
      },
    ];
    h.filesData.project.repoFileCount = 1;
    h.contentById.set("f-1", {
      content: "pragma solidity ^0.8.20;\ncontract Vault {}",
      lines: 2,
      bytes: 41,
      isBinary: false,
      isTruncated: false,
      maxLineLength: 24,
    });

    const { unmount } = render(<CodeViewer projectId="p1" />);
    await waitFor(() => {
      expect(screen.getByText("1 file")).toBeInTheDocument();
      expect(screen.getByText("contract Vault {}")).toBeInTheDocument();
    });
    unmount();

    render(
      <OverviewDashboard
        projectId="p1"
        insights={{
          days: 30,
          series: [],
          totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 },
          recentCommits: [],
          contributors: [],
        }}
        isInsightsLoading={false}
        isInsightsFetching={false}
        window={30}
        onWindowChange={vi.fn()}
        embeddingStatus="completed"
        indexedFileCount={1}
        totalFileCount={1}
        totalFiles={1}
        languages={[]}
        briefing={null}
      />,
    );

    expect(screen.getByText("1 / 1 file indexed")).toBeInTheDocument();
  });

  it("Large repo: preserves raw file count caption, caps partial index honestly, and caps CommandPalette to 100 items", () => {
    const manyFiles: FileEntry[] = Array.from({ length: 1201 }, (_, i) => ({
      id: `f-${i}`,
      path: `/src/module-${String(i).padStart(4, "0")}.ts`,
      language: "typescript",
      lines: 10,
      bytes: 200,
      chunkCount: i < 500 ? 1 : 0,
      tokenCount: i < 500 ? 50 : 0,
      indexState: i < 500 ? "indexed" : "not-indexed",
    }));

    const { unmount } = render(
      <CommandPalette
        open
        onOpenChange={vi.fn()}
        files={manyFiles}
        indexStatus="partial"
        onSelectFile={vi.fn()}
        onToggleInsights={vi.fn()}
        onCopyPath={vi.fn()}
        onCopyLink={vi.fn()}
        onAsk={vi.fn()}
        onShowShortcuts={vi.fn()}
        canAsk
      />,
    );

    expect(screen.getByText("Files (showing 100 of 1,201)")).toBeInTheDocument();
    unmount();

    render(
      <OverviewDashboard
        projectId="p-large"
        insights={{
          days: 30,
          series: [],
          totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 },
          recentCommits: [],
          contributors: [],
        }}
        isInsightsLoading={false}
        isInsightsFetching={false}
        window={30}
        onWindowChange={vi.fn()}
        embeddingStatus="partial"
        indexedFileCount={500}
        totalFileCount={500}
        totalFiles={1201}
        languages={[]}
        briefing={null}
      />,
    );

    expect(screen.getByText(/500 \/ 1,201 files indexed/)).toBeInTheDocument();
    expect(screen.getByText(/500 considered/)).toBeInTheDocument();
  });

  it("No commits: shows 'No recent activity', omits 'Switch to 90d', collapses Recent commits, and never prints '— (—)'", () => {
    render(
      <OverviewDashboard
        projectId="p-empty"
        insights={{
          days: 30,
          lastActivityAt: null,
          series: Array.from({ length: 30 }, (_, i) => ({
            date: `2026-03-${String((i % 28) + 1).padStart(2, "0")}`,
            commits: 0,
          })),
          totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 },
          recentCommits: [],
          contributors: [],
        }}
        isInsightsLoading={false}
        isInsightsFetching={false}
        window={30}
        onWindowChange={vi.fn()}
        embeddingStatus="completed"
        indexedFileCount={2}
        totalFileCount={2}
        totalFiles={2}
        totalCommits={0}
        languages={[]}
        briefing={null}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText("No recent activity")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Switch to 90d" })).not.toBeInTheDocument();
    expect(screen.getByText("No synced commits yet")).toBeInTheDocument();
    expect(screen.queryByText(/— \(—\)/)).not.toBeInTheDocument();
  });

  it("Sync failed: renders role='alert' banner with retry in Files and error detail in Overview readiness panel", () => {
    h.filesData.files = [
      {
        id: "f-1",
        path: "/index.ts",
        language: "typescript",
        lines: 5,
        bytes: 80,
        chunkCount: 1,
        tokenCount: 20,
        indexState: "indexed",
      },
    ];
    h.filesData.project.syncStatus = "failed";
    h.filesData.project.lastSyncError = "GitHub rate limit exceeded";

    const { unmount } = render(<CodeViewer projectId="p-fail" />);
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("Sync failed");
    expect(alerts[0]).toHaveTextContent("GitHub rate limit exceeded");
    fireEvent.click(screen.getByRole("button", { name: "Re-sync" }));
    expect(h.resyncMutate).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <OverviewDashboard
        projectId="p-fail"
        insights={{
          days: 30,
          series: [],
          totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 },
          recentCommits: [],
          contributors: [],
        }}
        isInsightsLoading={false}
        isInsightsFetching={false}
        window={30}
        onWindowChange={vi.fn()}
        embeddingStatus="completed"
        syncStatus="failed"
        lastSyncError="GitHub rate limit exceeded"
        indexedFileCount={1}
        totalFileCount={1}
        totalFiles={1}
        languages={[]}
        briefing={null}
      />,
    );

    expect(screen.getByText("GitHub rate limit exceeded")).toBeInTheDocument();
  });

  it("Zero credits: disables Overview Ask, disables Risk Analysis with FORBIDDEN handling, and blocks AskOutlinePanel", () => {
    h.creditsRemaining = 0;

    const { unmount } = render(
      <OverviewDashboard
        projectId="p-zero"
        insights={{
          days: 30,
          series: [],
          totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 },
          recentCommits: [],
          contributors: [],
        }}
        isInsightsLoading={false}
        isInsightsFetching={false}
        window={30}
        onWindowChange={vi.fn()}
        embeddingStatus="completed"
        indexedFileCount={2}
        totalFileCount={2}
        totalFiles={2}
        creditsRemaining={0}
        riskError="Insufficient AI credits."
        riskErrorCode="FORBIDDEN"
        onRunRiskAnalysis={vi.fn()}
        onAskAIWithPrompt={vi.fn()}
        languages={[]}
        briefing={null}
      />,
    );

    expect(screen.getByText("0 credits remaining")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Ask a question about this repository"),
    ).toBeDisabled();
    expect(screen.getByText("0 credits left")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Run analysis/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    unmount();

    render(
      <AskOutlinePanel
        projectId="p-zero"
        activeFilePath="/src/app.ts"
        activeFileContent="export const x = 1;"
        activeFileLanguage="typescript"
        selectedRange={null}
        onClearRange={vi.fn()}
        availablePaths={new Set(["/src/app.ts"])}
        askDisabledReason={null}
        activeTab="ask"
        onTabChange={vi.fn()}
        onJumpToCitation={vi.fn()}
        onJumpToLine={vi.fn()}
        onClose={vi.fn()}
        pendingQuestion={null}
        onPendingQuestionHandled={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: /Ask context:/ })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No credits remaining");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });
});

describe("Phase 5 — DashboardShell Cmd/Ctrl+B exemption & accessibility", () => {
  it("ignores Cmd/Ctrl+B on Files tab and /code-viewer/[id], toggles sidebar on Overview", () => {
    render(
      <DashboardShell>
        <div>workspace</div>
      </DashboardShell>,
    );
    const main = screen.getByRole("main");
    const sidebar = screen.getByTestId("mock-sidebar");

    expect(sidebar.getAttribute("data-collapsed")).toBe("false");
    expect(main.style.getPropertyValue("--sidebar-w")).toBe(
      `${SIDEBAR_WIDTH_EXPANDED}px`,
    );

    // Exempt: Files tab inside project page
    window.history.replaceState(
      null,
      "",
      "/dashboard/user-project/123e4567-e89b-12d3-a456-426614174000?section=files",
    );
    fireEvent.keyDown(window, { key: "b", metaKey: true });
    expect(sidebar.getAttribute("data-collapsed")).toBe("false");

    // Exempt: standalone /code-viewer/[id]
    window.history.replaceState(
      null,
      "",
      "/code-viewer/123e4567-e89b-12d3-a456-426614174000",
    );
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(sidebar.getAttribute("data-collapsed")).toBe("false");

    // Active: Overview tab
    window.history.replaceState(
      null,
      "",
      "/dashboard/user-project/123e4567-e89b-12d3-a456-426614174000",
    );
    fireEvent.keyDown(window, { key: "b", metaKey: true });
    expect(sidebar.getAttribute("data-collapsed")).toBe("true");
    expect(main.style.getPropertyValue("--sidebar-w")).toBe(
      `${SIDEBAR_WIDTH_COLLAPSED}px`,
    );

    // Respects defaultPrevented
    const prevented = new KeyboardEvent("keydown", {
      key: "b",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(sidebar.getAttribute("data-collapsed")).toBe("true");
  });

  it("CodeViewer ignores already-defaultPrevented keydown events and closes mobile drawer on Escape", async () => {
    setViewport(false);
    h.filesData.files = [
      {
        id: "f-1",
        path: "/index.ts",
        language: "typescript",
        lines: 2,
        bytes: 20,
        chunkCount: 1,
        tokenCount: 5,
        indexState: "indexed",
      },
    ];
    render(<CodeViewer projectId="p-a11y" />);

    const prevented = new KeyboardEvent("keydown", {
      key: "p",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(screen.queryByPlaceholderText("Search files by path, or type an action…")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Files" }));
    expect(screen.getByRole("dialog", { name: "Project files" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Project files" })).not.toBeInTheDocument();
    });
  });

  it("ReadmeOverview demotes markdown headings so no duplicate h1 is emitted and filters unsafe links", () => {
    render(
      <ReadmeOverview
        projectName="Vault"
        briefing={null}
        readmeContent={"# Vault Title\n\n[Bad](javascript:alert(1)) and [Good](https://example.com)"}
        readmePath="/README.md"
        fileCount={1}
        totalBranches={1}
        suggestions={[]}
        onPickFile={vi.fn()}
      />,
    );

    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Vault Title" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bad" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Good" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
  });

  it("ActivityPanel renders honest empty state without Switch to 90d when last commit is older than 90d", () => {
    render(
      <ActivityPanel
        series={[{ date: "2026-04-01", commits: 0 }]}
        summary={{ commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 }}
        days={30}
        requestedDays={30}
        lastActivityAt="2024-01-10T00:00:00.000Z"
        now={new Date("2026-04-01T00:00:00.000Z")}
        onWindowChange={vi.fn()}
      />,
    );

    expect(screen.getByText("No recent activity")).toBeInTheDocument();
    expect(screen.getByText(/Last commit Jan 10, 2024/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Switch to 90d" })).not.toBeInTheDocument();
  });
});
