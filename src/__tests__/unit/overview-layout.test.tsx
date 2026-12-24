import { render, screen, within, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { OverviewDashboard } from "@/features/projects/components/project-view/overview";
import { OverviewSkeleton } from "@/features/projects/components/project-view/overview/overview-skeleton";
import { props } from "./overview-fixture";

describe("Overview hierarchy", () => {
  it("puts the verified index first and labels all four KPI scopes", () => {
    render(<OverviewDashboard {...props} />);
    const cards = screen.getByRole("group", { name: "Project metrics" });
    const index = screen.getByRole("region", { name: "AI index" });
    expect(
      index.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(cards).getAllByRole("button")).toHaveLength(4);
    expect(within(cards).getAllByText("All time")).toHaveLength(2);
    expect(within(cards).getByText("30d")).toBeVisible();
    expect(within(cards).getByText("Snapshot")).toBeVisible();
    expect(screen.getAllByText("1 / 1 eligible file indexed")).toHaveLength(1);
  });
  it("keeps quiet projects compact and links to history", () => {
    const onNavigate = vi.fn();
    render(<OverviewDashboard {...props} onNavigate={onNavigate} />);
    expect(screen.queryByText("Recent commits")).toBeNull();
    expect(screen.queryByText("Open work")).toBeNull();
    expect(
      screen.getByText(/No commits recorded in the last 30 days/),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "View commit history" }),
    );
    expect(onNavigate).toHaveBeenCalledWith("commits");
  });
  it("keeps reports available on demand", () => {
    const setReportsOpen = vi.fn();
    render(<OverviewDashboard {...props} setReportsOpen={setReportsOpen} />);
    const button = screen.getByRole("button", {
      name: /briefing and risk analysis/,
    });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(setReportsOpen).toHaveBeenCalledWith(true);
  });
  it("keeps the zero credit notice and disables prompts", () => {
    render(<OverviewDashboard {...props} creditsRemaining={0} />);
    expect(screen.getAllByText("0 credits remaining")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Summarize key files" }),
    ).toBeDisabled();
  });
  it("uses the real four-card and two-column layout while loading", () => {
    const { container } = render(<OverviewSkeleton />);
    expect(container.querySelectorAll(".project-overview-metric")).toHaveLength(
      4,
    );
    expect(
      container.querySelector(".project-overview-layout"),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveAccessibleName(
      "Loading project overview",
    );
  });
});
