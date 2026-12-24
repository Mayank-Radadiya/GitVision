import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverviewDashboard } from "@/features/projects/components/project-view/overview";

const baseProps = {
  insights: {
    days: 30,
    series: [],
    priorSeries: [],
    totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 },
    work: {
      openIssues: 0,
      closedIssues: 0,
      openPullRequests: 0,
      mergedPullRequests: 0,
      medianOpenAgeDays: null,
    },
    contributors: [],
    fileLanguages: [],
  },
  isInsightsLoading: false,
  isInsightsFetching: false,
  window: 30 as const,
  onWindowChange: vi.fn(),
  languages: [],
  briefing: null,
  embeddingStatus: "completed",
  indexedFileCount: 1,
  totalFileCount: 1,
  totalFiles: 1,
  star: 4175,
  forks: 8166,
  totalCommits: 1280,
  totalContributors: 2,
  totalBranches: 3,
  syncStatus: "failed",
  lastSyncError: "GitHub rate limit exceeded",
};

afterEach(() => {
  cleanup();
});

describe("OverviewDashboard snapshot layout", () => {
  it("places the repository snapshot before the Ask panel", () => {
    render(<OverviewDashboard {...baseProps} />);

    const snapshot = screen.getByRole("region", { name: "Repository snapshot" });
    const askHeading = screen.getByRole("heading", { name: "Ask this repository" });
    expect(snapshot.compareDocumentPosition(askHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(snapshot).getByText("4,175")).toBeInTheDocument();
    expect(within(snapshot).getByText("1 / 1")).toBeInTheDocument();
  });

  it("keeps sync error, indexed file copy and core sections unique", () => {
    render(<OverviewDashboard {...baseProps} />);

    expect(screen.getAllByText("GitHub rate limit exceeded")).toHaveLength(1);
    expect(screen.queryByLabelText("Project metrics")).toBeNull();
    expect(screen.getByText("1 / 1 file indexed")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Commit activity" })).toBeInTheDocument();
  });

  it("frames dashboard sections as panels with Ask as a full-width command center", () => {
    const { container } = render(<OverviewDashboard {...baseProps} />);

    const ask = container.querySelector(".project-overview-ai");
    const layout = container.querySelector(".project-overview-layout");
    expect(ask).not.toBeNull();
    expect(layout).not.toBeNull();
    expect(
      ask!.compareDocumentPosition(layout!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.querySelectorAll(".project-overview-panel").length).toBeGreaterThanOrEqual(6);
  });

  it("preserves zero-credit notices exactly once", () => {
    render(<OverviewDashboard {...baseProps} creditsRemaining={0} />);

    expect(screen.getByText("0 credits remaining")).toBeInTheDocument();
    expect(screen.getByText("0 credits left")).toBeInTheDocument();
  });
});

describe("Overview design contract", () => {
  it("keeps sticky desktop status and avoids gradients or backdrop effects", () => {
    const css = readFileSync(
      resolve(
        process.cwd(),
        "src/features/projects/components/project-view/overview/overview.css",
      ),
      "utf8",
    );

    expect(css).toMatch(/\.project-overview-snapshot-grid/);
    expect(css).toMatch(/\.project-overview-panel/);
    expect(css).toMatch(/position:\s*sticky/);
    expect(css).toMatch(/min-height:\s*760px/);
    expect(css).not.toMatch(/linear-gradient|radial-gradient|backdrop-filter|backdrop-blur/);
  });
});
