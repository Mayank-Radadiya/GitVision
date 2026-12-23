import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const claimMutate = vi.fn();
let currentPathname = "/dashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
}));

vi.mock("next/image", () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={props.alt ?? ""} />
  ),
}));

vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({
    user: {
      fullName: "Ada Lovelace",
      imageUrl: "https://example.com/avatar.png",
      primaryEmailAddress: {
        emailAddress: "ada.lovelace.very.long.email@example-engineering.dev",
      },
    },
  }),
  SignOutButton: ({ children }: { children: React.ReactElement }) => children,
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "dark", setTheme: vi.fn() }),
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
    project: {
      getCredits: {
        useQuery: () => ({ data: 64 }),
      },
    },
    credits: {
      getClaimStatus: {
        useQuery: () => ({
          data: {
            balance: 64,
            maxCredits: 100,
            claimAmount: 50,
            dailyGrant: 5,
            lastClaimedAt: null,
            nextClaimAt: null,
            canClaim: true,
          },
        }),
      },
      claim: {
        useMutation: () => ({
          mutate: claimMutate,
          isPending: false,
        }),
      },
    },
  },
}));

import Sidebar from "@/src/features/dashboard/components/sidebar/sidebar";

describe("Sidebar redesign", () => {
  beforeEach(() => {
    currentPathname = "/dashboard";
    claimMutate.mockReset();
  });

  it("renders semantic landmarks, all 5 navigation links, credits, and profile when expanded", () => {
    const onToggle = vi.fn();
    render(<Sidebar isCollapsed={false} onToggle={onToggle} />);

    expect(
      screen.getByRole("complementary", { name: "Primary sidebar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Sidebar navigation" }),
    ).toBeInTheDocument();

    const expectedLinks = [
      ["Dashboard", "/dashboard"],
      ["Add Repository", "/create-project"],
      ["Chat", "/chat"],
      ["Code Viewer", "/code-viewer"],
      ["Settings", "/settings"],
    ] as const;

    for (const [label, href] of expectedLinks) {
      const link = screen.getByRole("link", { name: label });
      expect(link).toHaveAttribute("href", href);
    }

    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Chat" })).not.toHaveAttribute(
      "aria-current",
    );

    expect(screen.getByText("64")).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "AI credits remaining" }),
    ).toHaveAttribute("aria-valuenow", "64");

    fireEvent.click(screen.getByRole("button", { name: "Claim" }));
    expect(claimMutate).toHaveBeenCalledTimes(1);

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(
      screen.getByText("ada.lovelace.very.long.email@example-engineering.dev"),
    ).toHaveClass("truncate");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("supports collapsed state with expand toggle, accessible nav labels, credits claim, and sign out", () => {
    const onToggle = vi.fn();
    currentPathname = "/chat/session-123";
    render(<Sidebar isCollapsed onToggle={onToggle} />);

    expect(screen.getByRole("link", { name: "Chat" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Dashboard" })).not.toHaveAttribute(
      "aria-current",
    );

    const expandBtn = screen.getByRole("button", { name: "Expand sidebar" });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(expandBtn);
    expect(onToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", {
        name: "64 AI credits remaining. Claim daily credits",
      }),
    );
    expect(claimMutate).toHaveBeenCalledTimes(1);

    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});
