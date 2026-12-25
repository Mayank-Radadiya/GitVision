import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CodeViewerRepoItem } from "@/src/features/dashboard/server/router/services/projectService";

const h = vi.hoisted(() => ({
  refetch: vi.fn(),
  state: {
    data: undefined as CodeViewerRepoItem[] | undefined,
    isLoading: false,
    isError: true,
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      project: { getCodeViewerRepos: { invalidate: vi.fn() } },
    }),
    project: { resync: { useMutation: () => ({ mutate: vi.fn() }) } },
  },
}));
vi.mock("@/src/features/projects/hooks/use-project", () => ({
  useCodeViewerRepos: () => ({ ...h.state, refetch: h.refetch }),
  clearFileContentMetaCache: vi.fn(),
}));

import CodeViewerProjectGrid from "@/features/projects/components/code-viewer-project-grid";

beforeEach(() => {
  h.refetch.mockClear();
  h.state = { data: undefined, isLoading: false, isError: true };
});
afterEach(cleanup);

describe("repository hub recovery", () => {
  it("shows a retryable failure instead of claiming the account has no repositories", () => {
    render(<CodeViewerProjectGrid />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load repositories",
    );
    expect(screen.queryByText("No repositories yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.refetch).toHaveBeenCalledOnce();
  });

  it("shows the add-repository empty state only after a successful empty response", () => {
    h.state = { data: [], isLoading: false, isError: false };
    render(<CodeViewerProjectGrid />);
    expect(screen.getByText("No repositories yet")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: /Add repo/ })) {
      expect(link).toHaveAttribute("href", "/create-project");
    }
  });

  it("keeps cached repositories visible and explains a failed background refresh", () => {
    h.state.data = [
      {
        id: "repo-1",
        projectName: "Workspace",
        githubUrl: "https://github.com/acme/workspace",
        totalFiles: 12,
        totalBranches: 1,
        primaryLanguage: null,
        description: null,
        embeddingStatus: "completed",
        indexedFileCount: 12,
        totalFileCount: 12,
        lastSyncedAt: null,
        createdAt: new Date("2026-12-01T00:00:00Z"),
      },
    ];
    render(<CodeViewerProjectGrid />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Showing your last loaded list",
    );
    expect(screen.getByText("Workspace")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(h.refetch).toHaveBeenCalledOnce();
  });
});
