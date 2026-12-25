// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeAskContext } from "@/features/projects/components/project-view/code-viewer/ask-context";
import AskOutlinePanel from "@/features/projects/components/project-view/code-viewer/ask-outline-panel";
import CommandPalette from "@/features/projects/components/project-view/code-viewer/command-palette";
import ExplorerRail from "@/features/projects/components/project-view/code-viewer/explorer-rail";
import FileTree from "@/features/projects/components/project-view/code-viewer/file-tree";
import InstrumentStrip from "@/features/projects/components/project-view/code-viewer/instrument-strip";
import ReadmeOverview from "@/features/projects/components/project-view/code-viewer/readme-overview";
import CodeSurface from "@/features/projects/components/project-view/code-viewer/code-surface";
import CodeViewer from "@/features/projects/components/project-view/code-viewer";
import { formatViewerStrip } from "@/features/projects/components/project-view/code-viewer/file-stats";
import type {
  FileEntry,
  IndexedFileSummary,
  TreeNode,
} from "@/features/projects/components/project-view/code-viewer/utils";

const h = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  replace: vi.fn(),
  sendMessage: vi.fn(),
  stop: vi.fn(),
  setMessages: vi.fn(),
  resyncMutate: vi.fn(),
  scrollToIndex: vi.fn(),
  filesData: {
    files: [] as FileEntry[],
    project: {
      projectName: "EscrowProtocol",
      githubUrl: "https://github.com/acme/escrow",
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
  },
  contentById: new Map<
    string,
    { content: string; lines: number; bytes: number; isBinary: boolean; isTruncated: boolean; maxLineLength: number }
  >(),
  creditsRemaining: 12 as number | null,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => h.searchParams,
  useRouter: () => ({ replace: h.replace, push: vi.fn() }),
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
    useUtils: () => ({ chat: { getAll: { invalidate: vi.fn() } } }),
    chat: {
      create: {
        useMutation: () => ({
          mutateAsync: vi.fn().mockResolvedValue({ id: "inline-chat" }),
        }),
      },
    },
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
  useFileContentMeta: (_projectId: string, fileId?: string) => {
    const meta = fileId ? h.contentById.get(fileId) : undefined;
    return {
      data: meta,
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    };
  },
  useResyncProject: () => ({
    mutate: h.resyncMutate,
    isPending: false,
  }),
}));

vi.mock("@/features/projects/components/project-view/code-viewer/use-shiki-theme", () => ({
  useShikiTheme: () => ({ theme: "github-dark", selectTheme: vi.fn() }),
}));

vi.mock("@/features/projects/components/project-view/code-viewer/highlight", () => ({
  escapeHtml: (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  getCachedHighlight: () => undefined,
  getHighlightCacheKey: (theme: string, lang: string, content: string) =>
    `${theme}:${lang}:${content.length}`,
  highlightCode: async (code: string) =>
    `<pre class="shiki"><code>${code}</code></pre>`,
  isHighlighterReady: () => true,
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: (opts: { count: number }) => ({
    getTotalSize: () => opts.count * 22,
    getVirtualItems: () =>
      Array.from({ length: Math.min(opts.count, 50) }, (_, index) => ({
        key: index,
        index,
        start: index * 22,
        size: 22,
      })),
    measureElement: vi.fn(),
    scrollToIndex: h.scrollToIndex,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  h.searchParams = new URLSearchParams();
  h.creditsRemaining = 12;
  h.contentById.clear();
  window.sessionStorage.clear();

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: query.includes("1024px"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });

  if (!window.ResizeObserver) {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = vi.fn();
  }
  if (!window.requestAnimationFrame) {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
  } else {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 1;
    });
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const summary: IndexedFileSummary = {
  stored: 42,
  indexed: 20,
  skipped: 2,
  notIndexed: 22,
  chunks: 120,
  tokens: 15_000,
  lines: 4_200,
  bytes: 120_000,
};

describe("describeAskContext", () => {
  it("describes repo, file, and selection scopes explicitly", () => {
    const repo = describeAskContext(null, null);
    expect(repo.scope).toBe("repo");
    expect(repo.label).toBe("This repository");
    expect(repo.placeholder).toBe("Ask about this repository…");
    expect(repo.commandLabel).toBe("Ask about this repository");
    expect(
      repo.suggestions.some((s) => /connect to the repo/i.test(s.label)),
    ).toBe(false);

    const file = describeAskContext("/contracts/Vault.sol", null);
    expect(file.scope).toBe("file");
    expect(file.label).toBe("Vault.sol");
    expect(file.placeholder).toBe("Ask about Vault.sol…");
    expect(file.commandLabel).toBe("Ask about Vault.sol");
    expect(file.suggestions.some((s) => s.label.includes("Vault.sol"))).toBe(
      true,
    );

    const single = describeAskContext("/contracts/Vault.sol", {
      start: 10,
      end: 10,
    });
    expect(single.label).toBe("Vault.sol:L10");
    expect(single.placeholder).toBe("Ask about Vault.sol:L10…");
    expect(single.commandLabel).toBe("Ask about Vault.sol:L10");

    const range = describeAskContext("/contracts/Vault.sol", {
      start: 10,
      end: 25,
    });
    expect(range.scope).toBe("selection");
    expect(range.label).toBe("Vault.sol:L10–L25");
    expect(range.placeholder).toBe("Ask about Vault.sol:L10–L25…");
    expect(range.commandLabel).toBe("Ask about Vault.sol:L10–L25");
    expect(range.suggestions.some((s) => s.label.includes("L10–L25"))).toBe(
      true,
    );
  });
});

describe("AskOutlinePanel explicit context", () => {
  it("shows explicit repo context and matching suggestions when no file is open", () => {
    render(
      <AskOutlinePanel
        projectId="proj-1"
        activeFilePath={null}
        activeFileContent=""
        activeFileLanguage="text"
        selectedRange={null}
        onClearRange={() => {}}
        availablePaths={new Set()}
        askDisabledReason={null}
        activeTab="ask"
        onTabChange={() => {}}
        onJumpToCitation={() => {}}
        onJumpToLine={() => {}}
        onClose={() => {}}
        pendingQuestion={null}
        onPendingQuestionHandled={() => {}}
      />,
    );

    expect(screen.getByLabelText("Ask context: This repository")).toBeTruthy();
    expect(
      screen.getByPlaceholderText("Ask about this repository…"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "What does this repository do?" }),
    ).toBeTruthy();
    expect(screen.queryByText(/How does this connect to the repo/i)).toBeNull();
  });

  it("shows filename and line-range context when lines are selected", () => {
    const onClearRange = vi.fn();
    render(
      <AskOutlinePanel
        projectId="proj-1"
        activeFilePath="/contracts/Vault.sol"
        activeFileContent="contract Vault {}"
        activeFileLanguage="solidity"
        selectedRange={{ start: 10, end: 25 }}
        onClearRange={onClearRange}
        availablePaths={new Set(["/contracts/Vault.sol"])}
        askDisabledReason={null}
        activeTab="ask"
        onTabChange={() => {}}
        onJumpToCitation={() => {}}
        onJumpToLine={() => {}}
        onClose={() => {}}
        pendingQuestion={null}
        onPendingQuestionHandled={() => {}}
      />,
    );

    expect(
      screen.getByLabelText("Ask context: Vault.sol:L10–L25"),
    ).toBeTruthy();
    expect(
      screen.getByPlaceholderText("Ask about Vault.sol:L10–L25…"),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Clear selected line range" }),
    );
    expect(onClearRange).toHaveBeenCalledTimes(1);
  });
});

describe("CommandPalette dynamic Ask label and labeled metadata", () => {
  const paletteFiles: FileEntry[] = [
    {
      id: "1",
      path: "/contracts/Vault.sol",
      language: "solidity",
      lines: 73,
      indexState: "indexed",
    },
    {
      id: "2",
      path: "/contracts/Mock.sol",
      language: "solidity",
      lines: 1,
      indexState: "not-indexed",
    },
  ];

  it("matches Ask action label to active context and labels line counts and dots", () => {
    const { rerender } = render(
      <CommandPalette
        open
        onOpenChange={() => {}}
        files={paletteFiles}
        indexStatus="completed"
        onSelectFile={() => {}}
        onToggleInsights={() => {}}
        onCopyPath={() => {}}
        onCopyLink={() => {}}
        onAsk={() => {}}
        onShowShortcuts={() => {}}
        canAsk
        activeFilePath={null}
        selectedRange={null}
      />,
    );

    expect(screen.getByText("Ask about this repository")).toBeTruthy();
    expect(screen.getByLabelText("73 lines").textContent).toBe("73L");
    expect(screen.getByLabelText("1 line").textContent).toBe("1L");
    expect(screen.getByText("Indexed")).toBeTruthy();
    expect(screen.getByText("Not indexed")).toBeTruthy();

    rerender(
      <CommandPalette
        open
        onOpenChange={() => {}}
        files={paletteFiles}
        indexStatus="completed"
        onSelectFile={() => {}}
        onToggleInsights={() => {}}
        onCopyPath={() => {}}
        onCopyLink={() => {}}
        onAsk={() => {}}
        onShowShortcuts={() => {}}
        canAsk
        activeFilePath="/contracts/Vault.sol"
        selectedRange={{ start: 10, end: 25 }}
      />,
    );

    expect(screen.getByText("Ask about Vault.sol:L10–L25")).toBeTruthy();
  });
});

describe("FileTree and ExplorerRail labels", () => {
  const tree: TreeNode[] = [
    {
      name: "Vault.sol",
      path: "/Vault.sol",
      type: "file",
      children: [],
      language: "solidity",
      lines: 73,
      chunkCount: 2,
      tokenCount: 150,
      indexState: "indexed",
    },
    {
      name: "One.sol",
      path: "/One.sol",
      type: "file",
      children: [],
      language: "solidity",
      lines: 1,
      chunkCount: 0,
      tokenCount: 0,
      indexState: "not-indexed",
    },
  ];

  it("labels line counts with units and accessible labels", () => {
    render(
      <FileTree
        tree={tree}
        selectedPath={null}
        onSelect={() => {}}
        indexStatus="completed"
      />,
    );
    expect(screen.getByLabelText("73 lines").textContent).toBe("73L");
    expect(screen.getByLabelText("1 line").textContent).toBe("1L");
  });

  it("renders a subtle index status legend matching project state", () => {
    const { rerender } = render(
      <ExplorerRail
        query=""
        onQueryChange={() => {}}
        filter="all"
        onFilterChange={() => {}}
        counts={{ all: 2, searchable: 1, notIndexed: 1 }}
        tree={tree}
        visibleCount={2}
        totalCount={2}
        selectedPath=""
        onSelectFile={() => {}}
        onClose={() => {}}
        onOpenPalette={() => {}}
        indexStatus="completed"
      />,
    );
    const legend = screen.getByLabelText("Index status legend");
    expect(legend.textContent).toContain("Indexed");
    expect(legend.textContent).toContain("Skipped");
    expect(legend.textContent).toContain("Not indexed");

    rerender(
      <ExplorerRail
        query=""
        onQueryChange={() => {}}
        filter="all"
        onFilterChange={() => {}}
        counts={{ all: 2, searchable: 1, notIndexed: 1 }}
        tree={tree}
        visibleCount={2}
        totalCount={2}
        selectedPath=""
        onSelectFile={() => {}}
        onClose={() => {}}
        onOpenPalette={() => {}}
        indexStatus="failed"
      />,
    );
    expect(screen.getByLabelText("Index status legend").textContent).toContain(
      "Failed",
    );
  });
});

describe("InstrumentStrip and ReadmeOverview branch labels", () => {
  it("labels branches, avoids conflicting sync timestamps, and preserves sole /^\\d+ files?$/ match", () => {
    const strip = formatViewerStrip(summary, {
      status: "completed",
      repoFileCount: 50,
      estimatedTokens: 1000,
    });
    const { rerender } = render(
      <InstrumentStrip
        strip={strip}
        summary={summary}
        totalBranches={1}
        status="completed"
        progress={100}
        onShowRightPanel={() => {}}
      />,
    );

    expect(screen.getByText("1 branch")).toBeTruthy();
    const matches = screen.getAllByText(/^\d+ files?$/);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.textContent).toBe("42 files");

    rerender(
      <InstrumentStrip
        strip={strip}
        summary={summary}
        totalBranches={5}
        status="completed"
        progress={100}
        onShowRightPanel={() => {}}
      />,
    );
    expect(screen.getByText("5 branches")).toBeTruthy();
  });

  it("labels branches in ReadmeOverview", () => {
    render(
      <ReadmeOverview
        projectName="EscrowProtocol"
        briefing={null}
        readmeContent={null}
        readmePath={null}
        fileCount={12}
        totalBranches={1}
        suggestions={[]}
        onPickFile={() => {}}
      />,
    );
    expect(screen.getByText("1 branch")).toBeTruthy();
    expect(screen.queryAllByText(/^\d+ files?$/).length).toBe(0);
  });
});

describe("CodeSurface line actions and hidden-tab scroll sync", () => {
  it("renders Explain and Find risks toolbar buttons and invokes callbacks", () => {
    const onExplainSelection = vi.fn();
    const onFindRisksSelection = vi.fn();
    render(
      <CodeSurface
        content={"line 1\nline 2\nline 3"}
        language="solidity"
        theme="github-dark"
        lineCount={3}
        plainText
        selectedRange={{ start: 1, end: 2 }}
        onExplainSelection={onExplainSelection}
        onFindRisksSelection={onFindRisksSelection}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Explain" }));
    expect(onExplainSelection).toHaveBeenCalledWith({ start: 1, end: 2 });

    fireEvent.click(screen.getByRole("button", { name: "Find risks" }));
    expect(onFindRisksSelection).toHaveBeenCalledWith({ start: 1, end: 2 });
  });

  it("defers scroll while hidden and scrolls on activation or repeated nonce", () => {
    const { rerender } = render(
      <CodeSurface
        content={Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n")}
        language="text"
        theme="github-dark"
        lineCount={40}
        plainText
        isActive={false}
        highlightRange={{ start: 20, end: 20 }}
        highlightNonce={1}
      />,
    );
    expect(h.scrollToIndex).not.toHaveBeenCalled();

    rerender(
      <CodeSurface
        content={Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n")}
        language="text"
        theme="github-dark"
        lineCount={40}
        plainText
        isActive
        highlightRange={{ start: 20, end: 20 }}
        highlightNonce={1}
      />,
    );
    expect(h.scrollToIndex).toHaveBeenCalledWith(19, { align: "center" });

    h.scrollToIndex.mockClear();
    rerender(
      <CodeSurface
        content={Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n")}
        language="text"
        theme="github-dark"
        lineCount={40}
        plainText
        isActive
        highlightRange={{ start: 20, end: 20 }}
        highlightNonce={2}
      />,
    );
    expect(h.scrollToIndex).toHaveBeenCalledWith(19, { align: "center" });
  });
});

describe("CodeViewer Phase 4 integration", () => {
  it("auto-opens the single file in a 1-file repo with no ?file= param", async () => {
    h.filesData.files = [
      {
        id: "f1",
        path: "/Vault.sol",
        language: "solidity",
        lines: 3,
        bytes: 64,
        chunkCount: 1,
        tokenCount: 20,
        indexState: "indexed",
      },
    ];
    h.contentById.set("f1", {
      content: "pragma solidity ^0.8.20;\ncontract Vault {}\n",
      lines: 3,
      bytes: 64,
      isBinary: false,
      isTruncated: false,
      maxLineLength: 24,
    });

    render(<CodeViewer projectId="proj-1" />);

    await waitFor(() => {
      expect(screen.getByLabelText("Ask context: Vault.sol")).toBeTruthy();
    });
    expect(screen.getByText("Vault.sol", { selector: '[aria-current="page"]' })).toBeTruthy();
    expect(
      screen.getAllByRole("button").filter((btn) => btn.textContent?.includes("Quick open")),
    ).toHaveLength(1);
  });

  it("keeps multi-file repos on Overview with exactly one desktop Quick open button", () => {
    h.filesData.files = [
      {
        id: "f1",
        path: "/Vault.sol",
        language: "solidity",
        lines: 10,
        bytes: 200,
        chunkCount: 1,
        tokenCount: 50,
        indexState: "indexed",
      },
      {
        id: "f2",
        path: "/Token.sol",
        language: "solidity",
        lines: 10,
        bytes: 200,
        chunkCount: 1,
        tokenCount: 50,
        indexState: "indexed",
      },
    ];

    render(<CodeViewer projectId="proj-1" />);

    expect(screen.getByLabelText("Ask context: This repository")).toBeTruthy();
    // Mobile bar is display:none on desktop (`lg:hidden`), so check visible buttons
    // in desktop layout by querying all buttons containing the text "Quick open".
    const textButtons = screen
      .getAllByRole("button")
      .filter((btn) => btn.textContent?.includes("Quick open"));
    expect(textButtons).toHaveLength(1);
  });

  it("handles repeated fileRequest deep-links (same file, different line & same line) and Find risks selection", async () => {
    const content = Array.from(
      { length: 30 },
      (_, i) => `uint256 var${i + 1} = ${i + 1};`,
    ).join("\n");
    h.filesData.files = [
      {
        id: "f1",
        path: "/Vault.sol",
        language: "solidity",
        lines: 30,
        bytes: content.length,
        chunkCount: 2,
        tokenCount: 120,
        indexState: "indexed",
      },
      {
        id: "f2",
        path: "/Token.sol",
        language: "solidity",
        lines: 10,
        bytes: 120,
        chunkCount: 1,
        tokenCount: 40,
        indexState: "indexed",
      },
    ];
    h.contentById.set("f1", {
      content,
      lines: 30,
      bytes: content.length,
      isBinary: false,
      isTruncated: false,
      maxLineLength: 30,
    });

    const { rerender } = render(
      <CodeViewer
        projectId="proj-1"
        isActive={false}
        fileRequest={{ id: 1, path: "/Vault.sol", line: { start: 5, end: 5 } }}
      />,
    );
    expect(h.scrollToIndex).not.toHaveBeenCalled();

    rerender(
      <CodeViewer
        projectId="proj-1"
        isActive
        fileRequest={{ id: 1, path: "/Vault.sol", line: { start: 5, end: 5 } }}
      />,
    );
    await waitFor(() => {
      expect(h.scrollToIndex).toHaveBeenCalledWith(4, { align: "center" });
    });

    // Repeated deep-link to a different line in the same file
    h.scrollToIndex.mockClear();
    rerender(
      <CodeViewer
        projectId="proj-1"
        isActive
        fileRequest={{ id: 2, path: "/Vault.sol", line: { start: 18, end: 18 } }}
      />,
    );
    await waitFor(() => {
      expect(h.scrollToIndex).toHaveBeenCalledWith(17, { align: "center" });
    });

    // Repeated deep-link to the exact same line (new request id)
    h.scrollToIndex.mockClear();
    rerender(
      <CodeViewer
        projectId="proj-1"
        isActive
        fileRequest={{ id: 3, path: "/Vault.sol", line: { start: 18, end: 18 } }}
      />,
    );
    await waitFor(() => {
      expect(h.scrollToIndex).toHaveBeenCalledWith(17, { align: "center" });
    });

    // Select line 3 and click "Find risks" (exactly one CodeSurface mounts on desktop)
    const gutterBtn = await screen.findByRole("button", {
      name: "Select line 3",
    });
    fireEvent.click(gutterBtn);
    const findRisksBtn = await screen.findByRole("button", {
      name: "Find risks",
    });
    fireEvent.click(findRisksBtn);

    await waitFor(() => {
      expect(h.sendMessage).toHaveBeenCalledWith({
        text: expect.stringMatching(/Find potential risks in \/Vault\.sol \(line 3\).*AI suggestions/i),
      });
    });
  });

  it("preserves fileRequest line target when mounted on the same ?file= without ?line=", async () => {
    h.searchParams = new URLSearchParams("section=files&file=%2FVault.sol");
    const content = Array.from(
      { length: 25 },
      (_, i) => `uint256 line${i + 1} = ${i + 1};`,
    ).join("\n");
    h.filesData.files = [
      {
        id: "f1",
        path: "/Vault.sol",
        language: "solidity",
        lines: 25,
        bytes: content.length,
        chunkCount: 1,
        tokenCount: 80,
        indexState: "indexed",
      },
    ];
    h.contentById.set("f1", {
      content,
      lines: 25,
      bytes: content.length,
      isBinary: false,
      isTruncated: false,
      maxLineLength: 30,
    });

    render(
      <CodeViewer
        projectId="proj-1"
        isActive
        fileRequest={{ id: 1, path: "/Vault.sol", line: { start: 18, end: 18 } }}
      />,
    );

    await waitFor(() => {
      expect(h.scrollToIndex).toHaveBeenCalledWith(17, { align: "center" });
    });
  });

  it("does not hijack Cmd+P or ? shortcuts while Files tab is hidden (isActive=false)", () => {
    h.filesData.files = [
      {
        id: "f1",
        path: "/Vault.sol",
        language: "solidity",
        lines: 10,
        bytes: 120,
        chunkCount: 1,
        tokenCount: 40,
        indexState: "indexed",
      },
    ];

    render(<CodeViewer projectId="proj-1" isActive={false} />);

    fireEvent.keyDown(window, { key: "p", metaKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.keyDown(window, { key: "?" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("singularizes 1 file caption, hides null branch counts, and disables Ask when 0 files are indexed", () => {
    const oneFileSummary: IndexedFileSummary = {
      stored: 1,
      indexed: 0,
      skipped: 0,
      notIndexed: 1,
      chunks: 0,
      tokens: 0,
      lines: 10,
      bytes: 120,
    };
    const oneFileStrip = formatViewerStrip(oneFileSummary, {
      status: "completed",
      repoFileCount: 1,
      estimatedTokens: 0,
    });
    expect(oneFileStrip.storedCaption).toBe("1 file");
    expect(oneFileStrip.storedCaption).toMatch(/^\d+ files?$/);

    render(
      <>
        <InstrumentStrip
          strip={oneFileStrip}
          summary={oneFileSummary}
          totalBranches={null}
          status="completed"
          progress={100}
          onShowRightPanel={() => {}}
        />
        <ReadmeOverview
          projectName="EscrowProtocol"
          briefing={null}
          readmeContent={null}
          readmePath={null}
          fileCount={1}
          totalBranches={null}
          suggestions={[]}
          onPickFile={() => {}}
        />
      </>,
    );
    expect(screen.queryByText(/\d+\s+branch(es)?/i)).toBeNull();

    cleanup();

    h.filesData.files = [
      {
        id: "f1",
        path: "/Vault.sol",
        language: "solidity",
        lines: 10,
        bytes: 120,
        chunkCount: 0,
        tokenCount: 0,
        indexState: "not-indexed",
      },
      {
        id: "f2",
        path: "/Token.sol",
        language: "solidity",
        lines: 10,
        bytes: 120,
        chunkCount: 0,
        tokenCount: 0,
        indexState: "not-indexed",
      },
    ];
    render(<CodeViewer projectId="proj-1" isActive />);
    expect(
      screen.getByText(
        "No files are indexed yet. Re-sync the repository to ask questions.",
      ),
    ).toBeTruthy();
  });
});
