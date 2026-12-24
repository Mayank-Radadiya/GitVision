import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverviewDashboard } from "@/features/projects/components/project-view/overview";
import { Composition } from "@/features/projects/components/project-view/overview/composition";
import SectionRail from "@/features/projects/components/project-view/rail/section-rail";
import type { LanguageEntry } from "@/db/schema";

// ResizeObserver is a browser API; geometry itself has separate unit coverage.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);
afterEach(cleanup);
import { props, coverage, widget } from "./overview-fixture";
import {
  buildActivity,
  activityBounds,
} from "@/features/projects/server/overview-logic";
const activity = widget(
  buildActivity(
    30,
    activityBounds(30, new Date("2026-10-08T10:00Z")),
    [
      { date: "2026-10-08", commits: 4 },
      { date: "2026-09-08", commits: 2 },
    ],
    6,
    6,
    null,
  ),
);
const backlog = widget({
  openIssues: 3,
  closedIssues: 7,
  openPullRequests: 2,
  closedPullRequests: 9,
});

describe("project dashboard data and navigation", () => {
  it("preserves repository details on activity failure without reporting unknown counts as zero", () => {
    const retry = vi.fn();
    render(
      <OverviewDashboard
        {...props}
        activity={{ retry, failed: true, fetching: false }}
      />,
    );
    expect(screen.getByText(/Couldn’t load commit activity/)).toBeVisible();
    expect(screen.getByText("Recorded authors")).toBeVisible();
    expect(screen.getByText("Unavailable")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it("keeps prior period data accurately labelled while a different period is loading", () => {
    render(
      <OverviewDashboard
        {...props}
        activity={{ ...activity, fetching: true }}
        window={7}
        onNavigate={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "7d" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Previous 30 days")).toBeVisible();
    expect(screen.getByText("Current 30 days")).toBeVisible();
    expect(screen.queryByText("Current 7 days")).not.toBeInTheDocument();
    expect(screen.getByText(/Loading the 7-day view/)).toBeInTheDocument();
  });

  it("opens the correct detail section from the backlog rows in the status panel", () => {
    const navigate = vi.fn();
    render(
      <OverviewDashboard {...props} backlog={backlog} onNavigate={navigate} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Pull requests: 2 open/ }),
    );
    expect(navigate).toHaveBeenLastCalledWith("pull-requests");
    fireEvent.click(screen.getByRole("button", { name: /Issues: 3 open/ }));
    expect(navigate).toHaveBeenLastCalledWith("issues");
    expect(screen.getByLabelText("Project metrics")).toBeVisible();
  });

  it("does not lose omitted languages from the composition denominator", () => {
    const languages: LanguageEntry[] = Array.from({ length: 6 }, (_, i) => ({
      name: `Language ${i}`,
      size: 100,
      color: "#888888",
      percentage: 100 / 6,
    }));
    render(<Composition languages={languages} />);
    const bar = screen.getByRole("img");
    expect(bar.children).toHaveLength(6);
    const totalWidth = Array.from(bar.children).reduce(
      (sum, node) => sum + parseFloat((node as HTMLElement).style.width),
      0,
    );
    expect(totalWidth).toBeCloseTo(100);
    expect(screen.queryByText("Language 5")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /more languages/ }));
    expect(screen.getByText("Language 5")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Show fewer languages" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("supports keyboard section navigation with roving tab stops", () => {
    const navigate = vi.fn();
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const { rerender } = render(
      <SectionRail activeTab="overview" onTabChange={navigate} />,
    );
    fireEvent.keyDown(screen.getByRole("tab", { name: "Overview" }), {
      key: "ArrowRight",
    });
    expect(navigate).toHaveBeenLastCalledWith("commits");
    rerender(<SectionRail activeTab="issues" onTabChange={navigate} />);
    expect(screen.getByRole("tab", { name: "Issues" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    fireEvent.keyDown(screen.getByRole("tab", { name: "Issues" }), {
      key: "End",
    });
    expect(navigate).toHaveBeenLastCalledWith("settings");
    expect(scroll).toHaveBeenCalled();
  });
  it("shows eligible, verified coverage independently from stored count", () => {
    render(
      <OverviewDashboard
        {...props}
        coverage={widget({
          ...coverage,
          storedFiles: 428,
          eligibleFiles: 400,
          indexedFiles: 384,
          state: "partial",
        })}
      />,
    );
    expect(screen.getByText("384 / 400 eligible files indexed")).toBeVisible();
    expect(screen.getByText(/Answers use only/)).toBeVisible();
  });
  it("opens Contributors from recorded authors", () => {
    const onNavigate = vi.fn();
    render(<OverviewDashboard {...props} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    expect(onNavigate).toHaveBeenCalledWith("team");
  });
});
