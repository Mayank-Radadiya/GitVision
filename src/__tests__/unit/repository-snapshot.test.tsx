import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RepositorySnapshotDefault, {
  RepositorySnapshot,
} from "@/features/projects/components/project-view/overview/repository-snapshot";

vi.mock("@/features/projects/components/project-view/overview/use-now", () => ({
  useNow: () => new Date("2026-12-24T12:00:00.000Z"),
}));

describe("RepositorySnapshot", () => {
  it("renders six repository metrics and never duplicates the side-panel file phrase", () => {
    render(
      <RepositorySnapshot
        star={4175}
        forks={8166}
        totalCommits={1280}
        totalContributors={2}
        totalBranches={3}
        indexedFileCount={1}
        totalFileCount={1}
        lastSyncedAt={null}
      />,
    );

    const region = screen.getByRole("region", { name: "Repository snapshot" });
    expect(region).toBeInTheDocument();
    for (const label of [
      "Stars",
      "Forks",
      "Commits",
      "Contributors",
      "Branches",
      "Indexed files",
    ]) {
      expect(within(region).getByText(label)).toBeInTheDocument();
    }
    expect(within(region).getByText("4,175")).toBeInTheDocument();
    expect(within(region).getByText("8,166")).toBeInTheDocument();
    expect(within(region).getByText("1,280")).toBeInTheDocument();
    expect(within(region).getByText("2")).toBeInTheDocument();
    expect(within(region).getByText("3")).toBeInTheDocument();
    expect(within(region).getByText("1 / 1")).toBeInTheDocument();
    expect(within(region).queryByText("1 / 1 file indexed")).toBeNull();
    expect(within(region).getByText("Not synced yet")).toBeInTheDocument();
  });

  it("renders em dashes for unavailable metrics without NaN or undefined", () => {
    const { container } = render(
      <RepositorySnapshot
        star={null}
        forks={null}
        totalCommits={null}
        totalContributors={null}
        totalBranches={null}
        indexedFileCount={null}
        totalFileCount={null}
      />,
    );

    expect(screen.getAllByText("—")).toHaveLength(6);
    expect(container.textContent).not.toContain("NaN");
    expect(container.textContent).not.toContain("undefined");
  });

  it("renders skeleton placeholders instead of metrics while loading", () => {
    render(<RepositorySnapshot star={4175} isLoading />);

    expect(screen.getByRole("region", { name: "Repository snapshot" })).toBeInTheDocument();
    expect(screen.queryByText("4,175")).toBeNull();
    expect(screen.queryAllByText("—")).toHaveLength(0);
  });

  it("invokes details action only when provided", () => {
    const onOpenDetails = vi.fn();
    const { rerender } = render(
      <RepositorySnapshot star={1} onOpenDetails={onOpenDetails} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(onOpenDetails).toHaveBeenCalledTimes(1);

    rerender(<RepositorySnapshot star={1} />);
    expect(screen.queryByRole("button", { name: "View details" })).toBeNull();
  });

  it("exports a memoized component from both entry points", () => {
    const memoType = Symbol.for("react.memo");
    expect((RepositorySnapshot as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoType);
    expect((RepositorySnapshotDefault as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoType);
  });

  it("does not render the raw sync error message", () => {
    render(
      <RepositorySnapshot
        lastSyncError="GitHub rate limit exceeded"
        lastSyncedAt={null}
      />,
    );

    const region = screen.getByRole("region", { name: "Repository snapshot" });
    expect(within(region).queryByText(/GitHub rate limit exceeded/)).toBeNull();
  });
});
