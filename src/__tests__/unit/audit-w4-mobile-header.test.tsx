import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardShell } from "@/features/dashboard/components/dashboard-shell";
import { MobileMenuButton } from "@/features/dashboard/components/sidebar/components/SidebarMobile";
import CodeViewerLoading from "@/app/(main)/code-viewer/loading";

vi.mock("@/features/dashboard/components/sidebar/sidebar", () => ({
  default: () => <MobileMenuButton onClick={vi.fn()} />,
}));
vi.mock("@/features/dashboard/components/command-palette", () => ({
  CommandPalette: () => null,
}));

afterEach(cleanup);

describe("shared workspace navigation", () => {
  it("places a shared mobile navigation row before route content and exposes a keyboard skip link", () => {
    render(
      <DashboardShell>
        <h1>Settings</h1>
      </DashboardShell>,
    );
    const main = screen.getByRole("main");
    const row = main.previousElementSibling!;
    expect(row).toContainElement(
      screen.getByRole("link", { name: "GitVision" }),
    );
    expect(row).not.toContainElement(
      screen.getByRole("heading", { name: "Settings" }),
    );
    expect(main).toContainElement(
      screen.getByRole("heading", { name: "Settings" }),
    );
    expect(
      screen.getByRole("link", { name: "Skip to content" }),
    ).toHaveAttribute("href", `#${main.id}`);
    expect(main).toHaveAttribute("tabIndex", "-1");
    expect(
      screen.getAllByRole("button", { name: "Open navigation menu" }),
    ).toHaveLength(1);
  });

  it("announces repository loading without pretending that an empty list has loaded", () => {
    const { container } = render(<CodeViewerLoading />);
    expect(screen.getByLabelText("Loading repositories")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(container.textContent).not.toContain("No repositories yet");
  });
});
