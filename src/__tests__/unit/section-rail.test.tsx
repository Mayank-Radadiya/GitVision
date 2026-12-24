import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SectionRail from "@/src/features/projects/components/project-view/rail/section-rail";
import { shell, props } from "./overview-fixture";
vi.mock("@/features/projects/hooks/use-overview", () => ({
  useOverview: () => ({ ...props, busy: false }),
}));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: { project: { getCredits: { useQuery: () => ({ data: 1 }) } } },
}));
import ProjectPage from "@/src/features/projects/components/project-view/project-page";

vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: "p1" }),
  usePathname: () => "/dashboard/user-project/p1",
  useSearchParams: () => new URLSearchParams(window.location.search),
  // The page shell pushes to /chat/:id for the "Ask AI" call to action.
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/src/features/projects/hooks/use-project", () => ({
  useProjectDetails: () => ({
    data: {
      projectName: "demo",
      githubUrl: "https://github.com/acme/demo",
      star: 1,
      fork: 1,
      totalCommits: 1,
      totalContributors: 1,
      totalBranches: 1,
      languages: [],
    },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useProjectCommits: () => ({ data: { pages: [{ commits: [] }] } }),
  useProjectInsights: () => ({
    data: undefined,
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock("react-hot-toast", () => ({
  default: { loading: vi.fn(), dismiss: vi.fn(), error: vi.fn() },
}));

vi.mock(
  "@/src/features/projects/components/project-view/project-header",
  () => ({
    default: () => <div>header</div>,
  }),
);
vi.mock("@/src/features/projects/components/project-view/overview", () => ({
  default: () => <div>overview</div>,
}));
vi.mock("@/src/features/projects/components/project-view/code-viewer", () => ({
  default: () => <div>code viewer</div>,
}));
vi.mock(
  "@/src/features/projects/components/project-view/tab-content/commits-tab",
  () => ({ default: () => <div>commits</div> }),
);
vi.mock(
  "@/src/features/projects/components/project-view/tab-content/pr-tab",
  () => ({ default: () => <div>pull requests</div> }),
);
vi.mock(
  "@/src/features/projects/components/project-view/tab-content/issues-tab",
  () => ({ default: () => <div>issues</div> }),
);

vi.mock("@/features/projects/components/project-view/project-actions", () => ({
  useProjectActionController: () => ({}),
  ProjectActionsProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

const TAB_NAMES = [
  "Overview",
  "Commits",
  "Pull Requests",
  "Issues",
  "Files",
  "Contributors",
  "Settings",
];

describe("section rail", () => {
  it("is a tablist whose tabs each point at a panel", () => {
    render(<SectionRail activeTab="overview" onTabChange={vi.fn()} />);

    expect(screen.getByRole("tablist")).toBeInTheDocument();

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(TAB_NAMES.length);

    for (const tab of tabs) {
      expect(tab).toHaveAttribute("id");
      expect(tab.getAttribute("aria-controls")).toBeTruthy();
    }
    expect(screen.getByRole("tab", { name: /Overview/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: /Commits/ })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it.each([390, 1024, 1440])(
    "reports horizontal navigation at %ipx",
    (width) => {
      const previous = window.innerWidth;
      window.innerWidth = width;
      try {
        render(<SectionRail activeTab="overview" onTabChange={vi.fn()} />);
        expect(screen.getByRole("tablist")).toHaveAttribute(
          "aria-orientation",
          "horizontal",
        );
      } finally {
        window.innerWidth = previous;
      }
    },
  );

  it("badges a section with its open count, and hides the badge at zero", () => {
    render(
      <SectionRail
        activeTab="overview"
        onTabChange={vi.fn()}
        counts={{ issues: 12, "pull-requests": 0, files: 240 }}
      />,
    );
    const issues = screen.getByRole("tab", { name: /Issues/ });
    expect(issues).toHaveTextContent("12");
    expect(
      screen.getByRole("tab", { name: /Pull Requests/ }),
    ).not.toHaveTextContent("0");
    // Counts above 99 are clamped, so the badge never widens the rail.
    expect(screen.getByRole("tab", { name: /Files/ })).toHaveTextContent("99+");
  });

  it("uses one tab stop and supports arrow, Home, and End navigation", () => {
    const change = vi.fn();
    render(<SectionRail activeTab="overview" onTabChange={change} />);
    const overview = screen.getByRole("tab", { name: "Overview" });
    expect(overview).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Issues" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(change).toHaveBeenLastCalledWith("commits");
    expect(screen.getByRole("tab", { name: "Commits" })).toHaveFocus();
    fireEvent.keyDown(overview, { key: "End" });
    expect(change).toHaveBeenLastCalledWith("settings");
    fireEvent.keyDown(overview, { key: "Home" });
    expect(change).toHaveBeenLastCalledWith("overview");
    fireEvent.keyDown(overview, { key: "ArrowLeft" });
    expect(change).toHaveBeenLastCalledWith("settings");
  });

  it("navigates with left/right in the horizontally scrolling row", () => {
    window.innerWidth = 768;
    try {
      const change = vi.fn();
      render(<SectionRail activeTab="overview" onTabChange={change} />);
      const overview = screen.getByRole("tab", { name: "Overview" });
      fireEvent.keyDown(overview, { key: "ArrowRight" });
      expect(change).toHaveBeenLastCalledWith("commits");
      fireEvent.keyDown(overview, { key: "ArrowLeft" });
      expect(change).toHaveBeenLastCalledWith("settings");
      // The horizontal row must not also answer to the vertical arrows, or a
      // right-arrow keypress would move the selection in two directions at once.
      change.mockClear();
      fireEvent.keyDown(overview, { key: "ArrowDown" });
      expect(change).not.toHaveBeenCalled();
    } finally {
      window.innerWidth = 1024;
    }
  });

  it.each(TAB_NAMES)("renders the %s panel labelled by its tab", (name) => {
    render(
      <ProjectPage seed={{ shell, days: 30, scope: "user", streams: {} }} />,
    );

    const tab = screen.getByRole("tab", { name: new RegExp(name) });
    fireEvent.click(tab);

    const panel = document.getElementById(
      tab.getAttribute("aria-controls") as string,
    );
    expect(panel).not.toBeNull();
    expect(panel).toHaveAttribute("role", "tabpanel");
    expect(panel).toHaveAttribute("aria-labelledby", tab.getAttribute("id"));
  });
});
