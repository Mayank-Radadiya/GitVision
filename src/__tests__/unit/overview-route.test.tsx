import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { GET } from "../../../app/api/projects/[projectId]/overview/route";
import ProjectRouteError from "../../../app/(main)/dashboard/user-project/[projectId]/error";
import MissingProject from "../../../app/(main)/dashboard/user-project/[projectId]/not-found";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  shell: vi.fn(),
  activity: vi.fn(),
  coverage: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth: mocks.auth }));
vi.mock("@/features/projects/server/overview", () => ({
  getOverviewShell: mocks.shell,
  getOwnedActivity: mocks.activity,
  getCoverage: mocks.coverage,
}));
const id = "60ae27e2-f7eb-4250-8a60-b5966eaaea81";
function read(query = "section=activity", projectId = id) {
  return GET(
    new Request(
      "http://localhost/api/projects/" + projectId + "/overview?" + query,
    ),
    { params: Promise.resolve({ projectId }) },
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ userId: "viewer" });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe("overview read permissions", () => {
  it("requires a session before validation", async () => {
    mocks.auth.mockResolvedValue({ userId: null });
    const response = await read();
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.activity).not.toHaveBeenCalled();
  });
  it("rejects invalid ids, sections and ranges before database access", async () => {
    expect((await read("section=shell", "invalid")).status).toBe(400);
    expect((await read("section=other")).status).toBe(400);
    expect((await read("section=activity&range=8d")).status).toBe(400);
    expect(mocks.shell).not.toHaveBeenCalled();
    expect(mocks.activity).not.toHaveBeenCalled();
  });
  it("scopes every read to the owner and conceals missing projects", async () => {
    mocks.activity.mockResolvedValue(null);
    mocks.shell.mockResolvedValue(null);
    expect((await read("section=activity&range=90d")).status).toBe(404);
    expect(mocks.activity).toHaveBeenCalledWith(id, "viewer", 90);
    expect((await read("section=coverage")).status).toBe(404);
    expect(mocks.shell).toHaveBeenCalledWith(id, "viewer");
    expect(mocks.coverage).not.toHaveBeenCalled();
  });
  it("keeps failures distinct from empty records without leaking details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.shell.mockRejectedValue(new Error("private worker details"));
    const response = await read("section=shell");
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private worker");
  });
});
describe("project recovery", () => {
  it("renders only the digest and resets the route", () => {
    const reset = vi.fn();
    render(
      <ProjectRouteError
        error={Object.assign(new Error("private worker"), {
          digest: "ref-123",
        })}
        reset={reset}
      />,
    );
    expect(screen.getByText("Reference ref-123")).toBeVisible();
    expect(screen.queryByText(/private worker/)).toBeNull();
    fireEvent.click(screen.getByText("Try again"));
    expect(reset).toHaveBeenCalledOnce();
  });
  it("offers dashboard navigation if the project cannot be accessed", () => {
    render(<MissingProject />);
    expect(
      screen.getByRole("link", { name: "Back to Dashboard" }),
    ).toHaveAttribute("href", "/dashboard");
  });
});
