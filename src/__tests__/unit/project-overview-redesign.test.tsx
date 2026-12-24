import { coverage } from "./overview-fixture";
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
import type { RepoBriefing, RepoRiskReport } from "@/db/schema";
import {
  AiIntelligenceStrip,
  buildQuickPrompts,
} from "@/features/projects/components/project-view/overview/ai-intelligence-strip";
import {
  ActivityPanel,
  shouldOffer90dWindow,
} from "@/features/projects/components/project-view/overview/activity-panel";
import { ReadinessPanel } from "@/features/projects/components/project-view/overview/readiness-panel";
import { RiskAnalysisSection } from "@/features/projects/components/project-view/overview/risk-analysis-section";
import { TopContributors } from "@/features/projects/components/project-view/overview/top-contributors";
import { Composition } from "@/features/projects/components/project-view/overview/composition";
import { ageTone } from "@/features/projects/components/project-view/overview/work-items";
import { useProjectActionController } from "@/features/projects/components/project-view/project-actions";
import { CHAT_TURN_COST, RISK_ANALYSIS_COST } from "@/src/lib/credits-constants";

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

const SAMPLE_BRIEFING: RepoBriefing = {
  summary: "Escrow contract for milestone payouts.",
  description: "Solidity escrow vault with owner arbitration.",
  purpose: "Holds funds until buyer approval or arbitrator resolution.",
  techStack: ["Solidity", "Hardhat"],
  keyComponents: [
    {
      name: "MilestoneEscrow",
      role: "Tracks deposits and milestone releases.",
      paths: ["contracts/MilestoneEscrow.sol"],
      citations: [{ path: "contracts/MilestoneEscrow.sol", line: 12 }],
    },
    {
      name: "ArbitratorRegistry",
      role: "Manages approved dispute resolvers.",
      paths: ["contracts/ArbitratorRegistry.sol"],
    },
  ],
  architecture: "Escrow delegates dispute authority to ArbitratorRegistry.",
  entryPoints: [
    {
      label: "releaseMilestone",
      path: "contracts/MilestoneEscrow.sol",
      line: 84,
      note: "Transfers approved funds to the payee.",
    },
  ],
};

const SAMPLE_RISK_REPORT: RepoRiskReport = {
  summary: "Found one high-severity and one medium-severity pattern.",
  commitSha: "abc1234567890",
  generatedAt: "2026-12-20T00:00:00.000Z",
  aiGenerated: true,
  risks: [
    {
      title: "Unchecked external call return value",
      severity: "medium",
      description: "Return boolean from transfer is ignored.",
      file: "contracts/MilestoneEscrow.sol",
      line: 91,
      recommendation: "Check the return value or use SafeERC20.",
    },
    {
      title: "Potential reentrancy in withdraw",
      severity: "high",
      description: "External call occurs before clearing pending balance.",
      file: "contracts/MilestoneEscrow.sol",
      line: 112,
      endLine: 120,
      recommendation: "Apply checks-effects-interactions or ReentrancyGuard.",
    },
  ],
};

describe("overview redesign modules", () => {
  it("builds 4 repo-grounded prompts from briefing components, entry points, and stack", () => {
    const prompts = buildQuickPrompts(
      [{ name: "Solidity", color: "#AA6746", size: 1200, percentage: 100 }],
      SAMPLE_BRIEFING,
    );

    expect(prompts).toHaveLength(4);
    expect(prompts[0]?.label).toContain("MilestoneEscrow");
    expect(prompts[0]?.prompt).toContain("contracts/MilestoneEscrow.sol");
    expect(prompts[1]?.label).toContain("releaseMilestone");
    expect(prompts[1]?.prompt).toContain("line 84");
    expect(prompts[2]?.label).toContain("ArbitratorRegistry");
    expect(prompts[3]?.prompt.toLowerCase()).toContain("reentrancy");
  });

  it("skips whitespace-only component names and entry paths and produces unique labels", () => {
    const prompts = buildQuickPrompts([], {
      ...SAMPLE_BRIEFING,
      keyComponents: [
        { name: "   ", role: "blank", paths: ["   "] },
        {
          name: "RealVault",
          role: "Vault module",
          paths: ["   "],
          citations: [{ path: "contracts/RealVault.sol", line: 3 }],
        },
      ],
      entryPoints: [{ path: "   ", label: "ignored" }],
    });

    expect(prompts).toHaveLength(4);
    expect(prompts[0]?.label).toBe("How RealVault works");
    expect(prompts[0]?.prompt).toContain("contracts/RealVault.sol");
    expect(new Set(prompts.map((p) => p.label)).size).toBe(4);
    expect(prompts.some((p) => p.label.includes("ignored"))).toBe(false);
  });

  it("prioritizes indexing-incomplete placeholder over zero-credit placeholder", () => {
    render(
      <AiIntelligenceStrip
        coverage={{ ...coverage, state: "indexing", canAskAI: false }}
        languages={[]}
        creditsRemaining={0}
      />,
    );

    expect(
      screen.getByPlaceholderText(
        "Available once repository indexing completes…",
      ),
    ).toBeDisabled();
  });

  it("submits free-text questions and grounded prompt chips via onAskAIWithPrompt", () => {
    const onAskAIWithPrompt = vi.fn();
    render(
      <AiIntelligenceStrip
        coverage={coverage}
        languages={[
          { name: "Solidity", color: "#AA6746", size: 1200, percentage: 100 },
        ]}
        briefing={SAMPLE_BRIEFING}
        creditsRemaining={12}
        onAskAIWithPrompt={onAskAIWithPrompt}
      />,
    );

    expect(
      screen.getByText(new RegExp(`${CHAT_TURN_COST} credit / turn`)),
    ).toBeVisible();
    // Briefing summary lives only in RepoBriefingSection, not duplicated here.
    expect(screen.queryByText(SAMPLE_BRIEFING.summary)).not.toBeInTheDocument();

    const input = screen.getByLabelText("Ask a question about this repository");
    fireEvent.change(input, { target: { value: "  Who can release funds?  " } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(onAskAIWithPrompt).toHaveBeenCalledWith("Who can release funds?");

    fireEvent.click(
      screen.getByRole("button", { name: "How MilestoneEscrow works" }),
    );
    expect(onAskAIWithPrompt).toHaveBeenCalledWith(
      "Explain how MilestoneEscrow (contracts/MilestoneEscrow.sol) works and its main responsibilities.",
    );
  });

  it("disables Ask composer and chips when credits are zero or index is failed", () => {
    const { rerender } = render(
      <AiIntelligenceStrip
        coverage={coverage}
        languages={[]}
        creditsRemaining={0}
        onAskAIWithPrompt={vi.fn()}
      />,
    );

    expect(screen.getByText(/0 credits remaining/)).toBeVisible();
    expect(
      screen.getByLabelText("Ask a question about this repository"),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Explain repo architecture" }),
    ).toBeDisabled();

    rerender(
      <AiIntelligenceStrip
        coverage={{
          ...coverage,
          state: "error",
          canAskAI: false,
          indexedFiles: 0,
          latestIndexedAt: null,
        }}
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
  });

  it("shows index coverage, skipped/remaining semantics, and single Last sync fact in ReadinessPanel", () => {
    const { rerender } = render(
      <ReadinessPanel
        embeddingStatus="processing"
        indexedFileCount={180}
        totalFileCount={400}
        totalFiles={428}
        embeddingProgress={42}
        syncStatus="syncing"
        totalBranches={2}
        totalContributors={3}
        work={{
          openIssues: 0,
          closedIssues: 2,
          openPullRequests: 0,
          mergedPullRequests: 4,
          medianOpenAgeDays: null,
        }}
      />,
    );

    expect(screen.queryByText("Skipped")).not.toBeInTheDocument();
    expect(screen.getByText("Remaining")).toBeVisible();
    expect(screen.getByText("Run progress")).toBeVisible();
    expect(screen.getByText("Last sync")).toBeVisible();

    rerender(
      <ReadinessPanel
        embeddingStatus="partial"
        indexedFileCount={384}
        totalFileCount={400}
        totalFiles={428}
        chunks={12}
        tokens={4800}
        totalBranches={1}
        totalContributors={1}
        star={3}
        forks={1}
        lastActivityAt="2025-04-11T00:00:00.000Z"
        firstCommitAt="2025-04-11T00:00:00.000Z"
        work={{
          openIssues: 0,
          closedIssues: 2,
          openPullRequests: 0,
          mergedPullRequests: 4,
          medianOpenAgeDays: null,
        }}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText(/384 \/ 428 files indexed/)).toBeVisible();
    expect(screen.getByText(/400 considered/)).toBeVisible();
    expect(screen.getByText("Skipped")).toBeVisible();
    expect(screen.getAllByText("None open")).toHaveLength(2);
    expect(screen.getByText("Last commit")).toBeVisible();
    fireEvent.click(screen.getByText("Index details"));
    expect(screen.getByText(/12 chunks/)).toBeVisible();
    expect(screen.getByText(/4\.8K tokens/)).toBeVisible();
  });

  it("renders valid dl markup for sync errors and skips invalid commit dates in ReadinessPanel", () => {
    const { container } = render(
      <ReadinessPanel
        syncStatus="failed"
        lastSyncError="GitHub API rate limit exceeded"
        lastSyncedAt={null}
        lastActivityAt="not-a-valid-date"
        firstCommitAt="also-invalid"
        work={{
          openIssues: 0,
          closedIssues: 0,
          openPullRequests: 0,
          mergedPullRequests: 0,
          medianOpenAgeDays: null,
        }}
      />,
    );

    expect(screen.getByText("Never")).toBeVisible();
    expect(screen.getByText("GitHub API rate limit exceeded")).toBeVisible();
    // Direct children of <dl> must not be <p>.
    expect(container.querySelectorAll("dl > p")).toHaveLength(0);
    expect(screen.queryByText("Last commit")).not.toBeInTheDocument();
    expect(screen.queryByText("History since")).not.toBeInTheDocument();
  });

  it("shows 'No recent activity' with last commit date and hides 'Switch to 90d' when last commit is older than 90d", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    const onOpenCommits = vi.fn();
    const { container } = render(
      <ActivityPanel
        series={[
          { date: "2026-12-01", commits: 0 },
          { date: "2026-12-02", commits: 0 },
        ]}
        prior={[
          { date: "2026-11-01", commits: 0 },
          { date: "2026-11-02", commits: 0 },
        ]}
        summary={{ commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 }}
        days={30}
        lastActivityAt="2025-04-11T00:00:00.000Z"
        now={now}
        onWindowChange={vi.fn()}
        onOpenCommits={onOpenCommits}
      />,
    );

    expect(screen.getByText("No recent activity")).toBeVisible();
    expect(screen.getByText(/Last commit Apr 11, 2025/)).toBeVisible();
    expect(screen.getByText(/\(1y ago\)/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Switch to 90d" }),
    ).not.toBeInTheDocument();
    expect(container.querySelector("svg[role='img']")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "View commit history" }),
    );
    expect(onOpenCommits).toHaveBeenCalledOnce();
  });

  it("offers 'Switch to 90d' only when lastActivityAt or prior commits fall inside 90d", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    expect(
      shouldOffer90dWindow({
        requestedDays: 30,
        lastActivityAt: "2025-04-11T00:00:00.000Z",
        priorCount: 0,
        now,
      }),
    ).toBe(false);
    expect(
      shouldOffer90dWindow({
        requestedDays: 30,
        lastActivityAt: "2026-11-01T00:00:00.000Z",
        priorCount: 0,
        now,
      }),
    ).toBe(true);

    const onWindowChange = vi.fn();
    render(
      <ActivityPanel
        series={[]}
        summary={{ commitsInWindow: 0, priorWindowCommits: 5, activeDays: 0 }}
        days={30}
        now={now}
        onWindowChange={onWindowChange}
      />,
    );

    expect(screen.getByText("No recent activity")).toBeVisible();
    expect(
      screen.getByText(/5 commits landed in the previous 30 days/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Switch to 90d" }));
    expect(onWindowChange).toHaveBeenCalledWith(90);
  });

  it("uses 'Older than 90d' instead of 'Stale' for old open work items", () => {
    expect(ageTone(400).label).toBe("Older than 90d");
    expect(ageTone(400).label).not.toBe("Stale");
  });

  it("renders RiskAnalysisSection with credit cost upfront, AI suggestions label, sorted severities, and clickable file:line links", () => {
    const onRunAnalysis = vi.fn();
    const onOpenFile = vi.fn();
    const { rerender } = render(
      <RiskAnalysisSection
        riskReport={null}
        creditsRemaining={5}
        totalFiles={4}
        onRunAnalysis={onRunAnalysis}
        onOpenFile={onOpenFile}
      />,
    );

    expect(screen.getByText("AI suggestions")).toBeVisible();
    expect(screen.getByText(/Not run yet/)).toBeVisible();
    const runBtn = screen.getByRole("button", {
      name: new RegExp(`Run analysis \\(${RISK_ANALYSIS_COST} credit\\)`),
    });
    fireEvent.click(runBtn);
    expect(onRunAnalysis).toHaveBeenCalledWith(false);

    rerender(
      <RiskAnalysisSection
        riskReport={SAMPLE_RISK_REPORT}
        riskReportCommitSha="abc1234567890"
        lastSyncedCommitSha="abc1234567890"
        creditsRemaining={4}
        totalFiles={4}
        onRunAnalysis={onRunAnalysis}
        onOpenFile={onOpenFile}
      />,
    );

    expect(screen.getByText("Cached for current commit")).toBeVisible();
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("High");
    expect(items[1]).toHaveTextContent("Medium");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open contracts/MilestoneEscrow.sol, lines 112 to 120 in Files",
      }),
    );
    expect(onOpenFile).toHaveBeenCalledWith(
      "contracts/MilestoneEscrow.sol",
      112,
      120,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(`Re-run \\(${RISK_ANALYSIS_COST} credit\\)`),
      }),
    );
    expect(onRunAnalysis).toHaveBeenLastCalledWith(true);
  });

  it("handles zero-credit and empty-repo errors in RiskAnalysisSection", () => {
    const onSync = vi.fn();
    const { rerender } = render(
      <RiskAnalysisSection
        riskReport={null}
        creditsRemaining={0}
        totalFiles={2}
        error="Insufficient AI credits."
        errorCode="FORBIDDEN"
        onRunAnalysis={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Insufficient AI credits.",
    );
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Run analysis/ })).toBeDisabled();

    rerender(
      <RiskAnalysisSection
        riskReport={null}
        creditsRemaining={null}
        totalFiles={2}
        error="Insufficient AI credits."
        errorCode="FORBIDDEN"
        onRunAnalysis={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Run analysis/ })).toBeDisabled();

    rerender(
      <RiskAnalysisSection
        riskReport={{ ...SAMPLE_RISK_REPORT, generatedAt: "invalid-date" }}
        creditsRemaining={5}
        totalFiles={2}
        onRunAnalysis={vi.fn()}
      />,
    );
    expect(screen.queryByText("—")).not.toBeInTheDocument();

    rerender(
      <RiskAnalysisSection
        riskReport={null}
        creditsRemaining={5}
        totalFiles={0}
        error="No synced source files are available."
        errorCode="PRECONDITION_FAILED"
        onRunAnalysis={vi.fn()}
        onSync={onSync}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sync files" }));
    expect(onSync).toHaveBeenCalledOnce();
  });

  it("renders honest zero-risk message when report completes with no risks", () => {
    render(
      <RiskAnalysisSection
        riskReport={{ ...SAMPLE_RISK_REPORT, risks: [] }}
        totalFiles={2}
        creditsRemaining={3}
        onRunAnalysis={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/No potential risks reported in the analyzed files/),
    ).toBeVisible();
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

    act(() => {
      result.current.syncProject();
      result.current.syncProject();
    });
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
