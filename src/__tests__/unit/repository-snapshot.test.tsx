import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { RepositorySnapshot } from "@/features/projects/components/project-view/overview/repository-snapshot";
import { props, snapshot, widget } from "./overview-fixture";

it("separates closed work from open work without making a merge claim", () => {
  render(
    <RepositorySnapshot
      {...props}
      backlog={widget({
        openIssues: 0,
        closedIssues: 0,
        openPullRequests: 0,
        closedPullRequests: 2,
      })}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Pull requests: 0 open, 2 closed" }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Issues: 0 open, 0 closed" }),
  ).toBeVisible();
  expect(screen.queryByText(/merged/i)).toBeNull();
});
it("omits missing metadata without inventing default branch, authors or placeholders", () => {
  const { container } = render(
    <RepositorySnapshot
      {...props}
      snapshot={widget({
        ...snapshot,
        recordedAuthors: 0,
        lastCommitAt: null,
        fileLanguages: [],
      })}
    />,
  );
  expect(container.textContent).not.toMatch(
    /—|Recorded authors|Last recorded commit|Default branch|NaN|undefined/,
  );
});
it("keeps backlog visible while snapshot loads", () => {
  render(
    <RepositorySnapshot
      {...props}
      snapshot={{ ...props.snapshot, data: undefined, fetching: true }}
    />,
  );
  expect(screen.getByText("Pull requests")).toBeVisible();
  expect(screen.queryByText("Recorded authors")).toBeNull();
});
it("links to repository details and file viewer", () => {
  const onOpenDetails = vi.fn(),
    onNavigate = vi.fn();
  render(
    <RepositorySnapshot
      {...props}
      onOpenDetails={onOpenDetails}
      onNavigate={onNavigate}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  expect(onOpenDetails).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Open code viewer" }));
  expect(onNavigate).toHaveBeenCalledWith("files");
});
it("distinguishes failed counts from empty counts and retries locally", () => {
  const retry = vi.fn();
  render(
    <RepositorySnapshot
      {...props}
      backlog={{ retry, failed: true, fetching: false }}
    />,
  );
  expect(screen.queryByText("0 open")).toBeNull();
  expect(screen.getByText("Recorded authors")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});
it("uses the recorded UTC commit date and omits raw sync errors", () => {
  render(
    <RepositorySnapshot
      {...props}
      shell={{ ...props.shell, hasError: true }}
    />,
  );
  expect(screen.getByText("Apr 11, 2025")).toBeVisible();
  expect(screen.queryByText(/GitHub rate limit/)).toBeNull();
});
