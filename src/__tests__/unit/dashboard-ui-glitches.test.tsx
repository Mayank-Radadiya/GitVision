import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockData = {
  claimStatus: {
    balance: 100,
    maxCredits: 100,
    claimAmount: 50,
    dailyGrant: 5,
    lastClaimedAt: null as Date | null,
    nextClaimAt: null as Date | null,
    canClaim: false,
  },
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      project: {
        getCredits: { invalidate: vi.fn() },
        getDashboardData: { invalidate: vi.fn() },
      },
      credits: { getClaimStatus: { invalidate: vi.fn() } },
      user: { getCreditHistory: { invalidate: vi.fn() } },
    }),
    credits: {
      claim: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
  },
}));

vi.mock("@/features/dashboard/hooks/use-dashboard", () => ({
  useCredits: () => ({ data: mockData.claimStatus.balance }),
  useCreditClaimStatus: () => ({ data: mockData.claimStatus }),
}));

import ProjectCard from "@/features/dashboard/components/project-list/project-card";
import { SidebarCredits } from "@/features/dashboard/components/sidebar/components/SidebarCredits";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

beforeEach(() => {
  mockData.claimStatus = {
    balance: 100,
    maxCredits: 100,
    claimAmount: 50,
    dailyGrant: 5,
    lastClaimedAt: null,
    nextClaimAt: null,
    canClaim: false,
  };
});

describe("Dashboard UI and text-glitch regressions", () => {
  it("uses singular 'file' and 'commit' without verbose sync clutter in ProjectCard", () => {
    render(
      <ProjectCard
        id="p-1"
        projectName="tiny"
        githubUrl="https://github.com/acme/tiny.git"
        totalCommits={1}
        totalContributors={1}
        totalFiles={1}
        indexedFileCount={1}
        totalFileCount={1}
        lastSyncedAt={null}
        lastCommitDate={null}
        createdAt={new Date("2026-01-01T00:00:00.000Z")}
        index={0}
      />,
    );

    expect(screen.getByText("1 file")).toBeInTheDocument();
    expect(screen.getByText("1 commit")).toBeInTheDocument();
    expect(screen.getByText("acme/tiny")).toBeInTheDocument();
    expect(screen.queryByText(/Not synced yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Synced Never/i)).not.toBeInTheDocument();
  });

  it("displays disabled 'Full' button label when credits balance is at max", () => {
    render(
      <TooltipPrimitive.Provider>
        <SidebarCredits isCollapsed={false} />
      </TooltipPrimitive.Provider>,
    );

    expect(screen.getByText("Balance is full")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Full" });
    expect(button).toBeDisabled();
  });

  it("renders a compact cooldown label in SidebarCredits with full text in title", () => {
    mockData.claimStatus = {
      ...mockData.claimStatus,
      balance: 60,
      nextClaimAt: new Date(Date.now() + 18 * 60 * 60 * 1000),
      canClaim: false,
    };

    render(
      <TooltipPrimitive.Provider>
        <SidebarCredits isCollapsed={false} />
      </TooltipPrimitive.Provider>,
    );

    const cooldown = screen.getByText(/Next in \d+h/);
    expect(cooldown).toBeInTheDocument();
    expect(cooldown).toHaveAttribute("title", expect.stringMatching(/^Next claim /));
    expect(screen.getByRole("button", { name: "Claimed" })).toBeDisabled();
  });

  it("guards SidebarCredits progress bar against maxCredits === 0", () => {
    mockData.claimStatus = {
      ...mockData.claimStatus,
      balance: 10,
      maxCredits: 0,
      canClaim: false,
    };

    render(
      <TooltipPrimitive.Provider>
        <SidebarCredits isCollapsed={false} />
      </TooltipPrimitive.Provider>,
    );

    const bar = screen.getByRole("progressbar", { name: "AI credits remaining" });
    const fill = bar.firstElementChild as HTMLElement;
    expect(fill.style.width).not.toContain("NaN");
    expect(fill.style.width).not.toContain("Infinity");
  });

  it("keeps ProjectCard desktop quick actions above non-interactive metadata/status overlays", () => {
    const { rerender } = render(
      <ProjectCard
        id="p-hit"
        projectName="Portfolio"
        githubUrl="https://github.com/acme/portfolio"
        totalCommits={12}
        totalContributors={1}
        totalFiles={40}
        embeddingStatus="completed"
        onResync={vi.fn()}
        createdAt={new Date("2026-01-01T00:00:00.000Z")}
        index={0}
      />,
    );

    const codeLink = screen.getByRole("link", { name: "View code for Portfolio" });
    const actionsWrapper = codeLink.parentElement!;
    expect(actionsWrapper.className).toContain("z-20");

    const filesText = screen.getByText("40 files");
    expect(filesText.parentElement!.className).toContain("pointer-events-none");

    rerender(
      <ProjectCard
        id="p-hit"
        projectName="Portfolio"
        githubUrl="https://github.com/acme/portfolio"
        totalCommits={12}
        totalContributors={1}
        totalFiles={40}
        embeddingStatus="processing"
        embeddingProgress={50}
        onResync={vi.fn()}
        createdAt={new Date("2026-01-01T00:00:00.000Z")}
        index={0}
      />,
    );

    const statusWrapper = screen.getByText("Indexing").closest("div")!;
    expect(statusWrapper.className).toContain("sm:pointer-events-none");
  });
});
