import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardProject } from "@/features/dashboard/types/dashboard.types";

const mockListeners = new Set<() => void>();
let mockVersion = 0;
function notifyMockState() {
  mockVersion += 1;
  for (const listener of mockListeners) listener();
}
function useMockVersion() {
  return useSyncExternalStore(
    (cb) => {
      mockListeners.add(cb);
      return () => mockListeners.delete(cb);
    },
    () => mockVersion,
    () => mockVersion,
  );
}

const pushMock = vi.fn();
const resyncMutate = vi.fn();
const claimMutate = vi.fn();
const invalidateMock = vi.fn();

const mockState = {
  projects: [] as DashboardProject[],
  projectsError: false,
  credits: 50,
  creditsError: false,
  claimStatus: {
    balance: 50,
    maxCredits: 100,
    claimAmount: 50,
    dailyGrant: 5,
    lastClaimedAt: null as Date | null,
    nextClaimAt: null as Date | null,
    canClaim: true,
  },
  commitChart: [] as { date: string; commits: number }[],
  commitChartError: false,
  commitChartWindow: [] as { date: string; commits: number }[],
  lastCommitDate: null as Date | null,
  languages: [] as {
    name: string;
    color: string | null;
    size: number;
    percentage: number;
  }[],
  languagesError: false,
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      project: {
        getDashboardData: { invalidate: invalidateMock },
        getCommitChart: { invalidate: invalidateMock },
        getCredits: { invalidate: invalidateMock },
      },
      credits: { getClaimStatus: { invalidate: invalidateMock } },
      user: { getCreditHistory: { invalidate: invalidateMock } },
    }),
    project: {
      resync: {
        useMutation: () => ({
          mutate: resyncMutate,
          isPending: false,
        }),
      },
    },
    credits: {
      claim: {
        useMutation: () => ({
          mutate: claimMutate,
          isPending: false,
        }),
      },
    },
  },
}));

vi.mock("@/features/dashboard/hooks/use-dashboard", () => ({
  useUserProjects: () => {
    useMockVersion();
    return {
      data: mockState.projects,
      isLoading: false,
      isError: mockState.projectsError,
    };
  },
  useCredits: () => ({
    data: mockState.credits,
    isLoading: false,
    isError: mockState.creditsError,
  }),
  useCreditClaimStatus: () => ({
    data: mockState.claimStatus,
    isLoading: false,
  }),
  useCommitChart: () => ({
    data: mockState.commitChart,
    isLoading: false,
    isError: mockState.commitChartError,
  }),
  useCommitChartWindow: () => ({
    data: mockState.commitChartWindow,
    isLoading: false,
    isError: mockState.commitChartError,
  }),
  useLastCommitDate: () => ({
    data: mockState.lastCommitDate,
    isLoading: false,
  }),
  useLanguageBreakdown: () => ({
    data: mockState.languages,
    isLoading: false,
    isError: mockState.languagesError,
  }),
}));

import NeedsAttention from "@/features/dashboard/components/needs-attention";
import LanguageBreakdown from "@/features/dashboard/components/language-breakdown";
import StatsSection from "@/features/dashboard/components/stats-section/stats-section";
import CommitChart from "@/features/dashboard/components/commit-chart";
import ProjectList from "@/features/dashboard/components/project-list/project-list";
import ProjectCard from "@/features/dashboard/components/project-list/project-card";

function makeProject(overrides: Partial<DashboardProject> = {}): DashboardProject {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    projectName: "alpha",
    githubUrl: "https://github.com/acme/alpha",
    star: 10,
    forks: 2,
    totalCommits: 42,
    totalBranches: 2,
    totalContributors: 3,
    totalFiles: 120,
    languages: [
      { name: "TypeScript", color: "#3178c6", size: 800, percentage: 80 },
      { name: "CSS", color: "#818cf8", size: 200, percentage: 20 },
    ],
    embeddingStatus: "completed",
    embeddingProgress: 100,
    indexedFileCount: 120,
    totalFileCount: 120,
    embeddingError: null,
    lastEmbeddingAttempt: null,
    lastSyncedAt: new Date(),
    lastCommitDate: new Date("2026-01-10T00:00:00.000Z"),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  pushMock.mockReset();
  resyncMutate.mockReset();
  claimMutate.mockReset();
  invalidateMock.mockReset();

  mockState.projects = [makeProject()];
  mockState.projectsError = false;
  mockState.credits = 50;
  mockState.creditsError = false;
  mockState.claimStatus = {
    balance: 50,
    maxCredits: 100,
    claimAmount: 50,
    dailyGrant: 5,
    lastClaimedAt: null,
    nextClaimAt: null,
    canClaim: true,
  };
  mockState.commitChart = [];
  mockState.commitChartError = false;
  mockState.commitChartWindow = [];
  mockState.lastCommitDate = new Date("2026-01-10T00:00:00.000Z");
  mockState.languages = [
    { name: "TypeScript", color: "#3178c6", size: 800, percentage: 80 },
    { name: "CSS", color: "#818cf8", size: 200, percentage: 20 },
  ];
  mockState.languagesError = false;
});

describe("StatsSection", () => {
  it("renders 4 glowing stat cards without credits", () => {
    render(
      <StatsSection
        stats={{
          totalProjects: 3,
          totalCommits: 45,
          totalFiles: 300,
          userCredits: 80,
        }}
        readyCount={2}
      />,
    );

    expect(screen.getByText("Projects")).toBeInTheDocument();
    expect(screen.getByText("Files")).toBeInTheDocument();
    expect(screen.getByText("Commits")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.queryByText(/credits/i)).not.toBeInTheDocument();
    expect(screen.getByText("2 of 3 ready")).toBeInTheDocument();
  });

  it("shows 'All ready' when every repo is indexed", () => {
    render(
      <StatsSection
        stats={{
          totalProjects: 2,
          totalCommits: 18,
          totalFiles: 42,
          userCredits: 75,
        }}
        readyCount={2}
      />,
    );

    expect(screen.getByText("All ready")).toBeInTheDocument();
  });

  it("displays indexedFilesCount instead of raw totalFiles when provided", async () => {
    render(
      <StatsSection
        stats={{
          totalProjects: 2,
          totalCommits: 10,
          totalFiles: 1200,
          userCredits: 50,
        }}
        readyCount={1}
        indexedFilesCount={500}
      />,
    );

    expect(await screen.findByText("500", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByText("1,200")).not.toBeInTheDocument();
  });
});

describe("Minimalist ProjectList & ProjectCard (no Chat actions)", () => {
  it("renders calm rows without any Chat button and supports sorting by Recently Synced", () => {
    const olderSync = new Date("2026-01-01T00:00:00.000Z");
    const newerSync = new Date("2026-06-01T00:00:00.000Z");
    mockState.projects = [
      makeProject({ id: "p-old", projectName: "OlderRepo", lastSyncedAt: olderSync }),
      makeProject({ id: "p-new", projectName: "NewerRepo", lastSyncedAt: newerSync }),
    ];

    render(<ProjectList />);

    expect(screen.getByText("Your Projects")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /chat/i })).not.toBeInTheDocument();

    const sort = screen.getByLabelText("Sort projects");
    expect(within(sort).queryByRole("option", { name: /star/i })).not.toBeInTheDocument();
    fireEvent.change(sort, { target: { value: "synced" } });

    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings[0]).toHaveTextContent("NewerRepo");
    expect(headings[1]).toHaveTextContent("OlderRepo");
  });

  it("hides status pill when ready and shows progress pill when indexing", () => {
    const { rerender } = render(
      <ProjectCard
        id="p1"
        projectName="Portfolio"
        githubUrl="https://github.com/acme/portfolio.git"
        totalCommits={17}
        totalContributors={1}
        totalFiles={42}
        languages={[{ name: "TypeScript", color: "#3b82f6", size: 100, percentage: 100 }]}
        embeddingStatus="completed"
        createdAt={new Date()}
        index={0}
      />,
    );

    expect(screen.getByText("acme/portfolio")).toBeInTheDocument();
    expect(screen.getByText("42 files")).toBeInTheDocument();
    expect(screen.getByText("17 commits")).toBeInTheDocument();
    expect(screen.queryByText("Ready")).not.toBeInTheDocument();
    expect(screen.queryByText(/Not synced yet/i)).not.toBeInTheDocument();

    rerender(
      <ProjectCard
        id="p1"
        projectName="Portfolio"
        githubUrl="https://github.com/acme/portfolio.git"
        totalCommits={17}
        totalContributors={1}
        totalFiles={42}
        embeddingStatus="processing"
        embeddingProgress={64}
        createdAt={new Date()}
        index={0}
      />,
    );

    expect(screen.getByText("Indexing")).toBeInTheDocument();
    expect(screen.getByText("64%")).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "Indexing progress for Portfolio" }),
    ).toHaveAttribute("aria-valuenow", "64");
  });
});

describe("NeedsAttention", () => {
  it("flags failed indexing, outdated repo (>30d), never-synced (>24h), and low credits", () => {
    const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    mockState.projects = [
      makeProject({ id: "p-fail", projectName: "broken", embeddingStatus: "failed" }),
      makeProject({
        id: "p-stale",
        projectName: "old-repo",
        lastSyncedAt: fortyDaysAgo,
      }),
      makeProject({
        id: "p-never",
        projectName: "never-synced",
        lastSyncedAt: null,
        createdAt: twoDaysAgo,
      }),
      makeProject({
        id: "p-fresh",
        projectName: "just-created",
        lastSyncedAt: null,
        createdAt: oneHourAgo,
      }),
    ];
    mockState.credits = 10;

    render(<NeedsAttention />);

    expect(screen.getByText("broken indexing failed")).toBeInTheDocument();
    expect(screen.getByText("old-repo is outdated")).toBeInTheDocument();
    expect(screen.getByText("never-synced has never synced")).toBeInTheDocument();
    expect(screen.queryByText(/just-created/)).not.toBeInTheDocument();
    expect(screen.getByText("Low credits (10 remaining)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(resyncMutate).toHaveBeenCalledWith({ projectId: "p-fail" });

    fireEvent.click(screen.getByRole("button", { name: "Claim" }));
    expect(claimMutate).toHaveBeenCalledTimes(1);
  });

  it("shows calm single-line all clear when repos are healthy and credits > 20", () => {
    mockState.projects = [makeProject({ lastSyncedAt: new Date() })];
    mockState.credits = 80;

    render(<NeedsAttention />);
    expect(screen.getByText("All clear — no open items")).toBeInTheDocument();
  });

  it("disables Claim button during cooldown", () => {
    mockState.credits = 5;
    mockState.claimStatus = {
      ...mockState.claimStatus,
      balance: 5,
      nextClaimAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
      canClaim: false,
    };

    render(<NeedsAttention />);
    expect(screen.getByRole("button", { name: "Claimed" })).toBeDisabled();
  });

  it("uses claimAmount from claimStatus instead of hardcoding +50", () => {
    mockState.credits = 10;
    mockState.claimStatus = {
      ...mockState.claimStatus,
      balance: 10,
      claimAmount: 25,
    };

    render(<NeedsAttention />);
    expect(screen.getByText(/Claim \+25 credits now/)).toBeInTheDocument();
  });

  it("shows error state instead of All clear when data fails to load", () => {
    mockState.projectsError = true;

    render(<NeedsAttention />);
    expect(
      screen.getByText(/Couldn't check repository and credit status/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/all clear/i)).not.toBeInTheDocument();
  });
});

describe("LanguageBreakdown", () => {
  it("filters tech stack by selected project client-side", () => {
    mockState.projects = [
      makeProject({
        id: "p1",
        projectName: "frontend",
        languages: [{ name: "TypeScript", color: "#3178c6", size: 100, percentage: 100 }],
      }),
      makeProject({
        id: "p2",
        projectName: "backend",
        languages: [{ name: "Rust", color: "#f97316", size: 100, percentage: 100 }],
      }),
    ];

    render(<LanguageBreakdown />);
    const select = screen.getByLabelText("Filter tech stack by project");
    fireEvent.change(select, { target: { value: "p2" } });

    expect(screen.getByText(/Rust/)).toBeInTheDocument();
    expect(screen.queryByText(/TypeScript/)).not.toBeInTheDocument();
  });

  it("shows error state when tech stack fails to load", () => {
    mockState.languagesError = true;
    render(<LanguageBreakdown />);
    expect(
      screen.getByText(/Couldn't load tech stack right now/i),
    ).toBeInTheDocument();
  });

  it("falls back to All projects if the selected project is removed", () => {
    mockState.projects = [
      makeProject({ id: "p1", projectName: "frontend" }),
      makeProject({
        id: "p2",
        projectName: "backend",
        languages: [{ name: "Rust", color: "#f97316", size: 100, percentage: 100 }],
      }),
    ];
    mockState.languages = [
      { name: "TypeScript", color: "#3178c6", size: 100, percentage: 50 },
      { name: "Rust", color: "#f97316", size: 100, percentage: 50 },
    ];

    render(<LanguageBreakdown />);
    const select = screen.getByLabelText("Filter tech stack by project");
    fireEvent.change(select, { target: { value: "p2" } });
    expect(screen.queryByText(/TypeScript/)).not.toBeInTheDocument();

    act(() => {
      mockState.projects = [makeProject({ id: "p1", projectName: "frontend" })];
      notifyMockState();
    });
    expect(screen.getByText(/TypeScript/)).toBeInTheDocument();
  });
});

describe("CommitChart empty state", () => {
  it("shows error state instead of empty state when query fails", () => {
    mockState.commitChartError = true;
    render(<CommitChart />);
    expect(
      screen.getByText(/Couldn't load commit activity right now/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/No commits in the last/i),
    ).not.toBeInTheDocument();
  });

  it("shows last commit date in UTC and syncs directly for a single repo", () => {
    mockState.projects = [makeProject({ id: "only-repo", projectName: "solo" })];
    mockState.lastCommitDate = new Date("2026-01-10T00:00:00.000Z");

    render(<CommitChart />);

    expect(screen.getByText(/Last commit on Jan 10, 2026 \(UTC\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(resyncMutate).toHaveBeenCalledWith({ projectId: "only-repo" });
  });

  it("opens a repo picker popover when multiple repos exist", () => {
    mockState.projects = [
      makeProject({ id: "repo-a", projectName: "alpha" }),
      makeProject({ id: "repo-b", projectName: "beta" }),
    ];

    render(<CommitChart />);

    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    const prompt = screen.getByText("Choose a repository to sync");
    const popover = prompt.parentElement!;
    fireEvent.click(within(popover).getByRole("button", { name: "beta" }));
    expect(resyncMutate).toHaveBeenCalledWith({ projectId: "repo-b" });
  });
});
