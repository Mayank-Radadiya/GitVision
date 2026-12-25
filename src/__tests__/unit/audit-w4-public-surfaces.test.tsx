import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import type { ReactNode } from "react";
import Footer from "@/features/landing/components/footer";
import {
  FOOTER_LINKS,
  SOCIAL_LINKS,
} from "@/features/landing/components/footer/constants";
import { PLANS } from "@/features/landing/components/pricing-section/constants";
import { PricingCard } from "@/features/landing/components/pricing-section/pricing-card";
import PrivacyPolicy from "@/app/legal/privacy-policy/page";
import TermsOfService from "@/app/legal/terms-of-service/page";
import { CtaContent } from "@/features/landing/components/cta-section/cta-content";

vi.mock("@/shared/components/theme/mode-toggle", () => ({
  default: () => <button aria-label="Toggle theme" />,
}));
vi.mock("@/shared/components/effects/spotlight-card", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

afterEach(cleanup);

describe("public navigation destinations", () => {
  it("uses one keyboard control per call to action without nesting buttons in links", () => {
    const { container } = render(<CtaContent isInView />);
    expect(container.querySelector("a button, button a")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Sign up for free" }),
    ).toHaveAttribute("href", "/sign-up");
    expect(
      screen.getByRole("link", { name: "See how it works" }),
    ).toHaveAttribute("href", "/#features");
  });

  it("renders only working route, section, or contact destinations in the footer", () => {
    render(<Footer />);
    const hrefs = [
      ...FOOTER_LINKS.flatMap((group) => group.links),
      ...SOCIAL_LINKS,
    ].map((link) => link.href);
    for (const href of hrefs) {
      expect(href).not.toBe("#");
      expect(href).not.toBe("#contact");
      if (href.startsWith("mailto:")) {
        expect(href).toBe("mailto:work.xyz.09@gmail.com");
      } else if (href.startsWith("/#")) {
        const section = href.slice(2);
        const source = readFileSync(
          `src/features/landing/components/${section}-section/${section}-section.tsx`,
          "utf8",
        );
        expect(source).toContain(`id="${section}"`);
      } else {
        expect(
          existsSync(`app${href}/page.tsx`) ||
            existsSync(`app/(auth)${href}/page.tsx`),
        ).toBe(true);
      }
    }
    expect(
      screen.getByRole("link", { name: "Privacy Policy" }),
    ).toHaveAttribute("href", "/legal/privacy-policy");
    expect(
      screen.queryByRole("link", { name: "Twitter" }),
    ).not.toBeInTheDocument();
  });

  it("keeps paid plans visibly unavailable and gives the free plan a working signup link", () => {
    render(
      <>
        {PLANS.map((plan) => (
          <PricingCard key={plan.name} plan={plan} />
        ))}
      </>,
    );
    expect(
      screen.getByRole("button", { name: "Pro · Coming soon" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Team · Coming soon" }),
    ).toBeDisabled();
    expect(screen.getAllByText("Planned · Not available yet")).toHaveLength(2);
    expect(screen.queryByText("Most Popular")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Get Started/ })).toHaveAttribute(
      "href",
      "/sign-up",
    );
  });
});

describe("accurate legal documents", () => {
  it.each([
    ["privacy", PrivacyPolicy],
    ["terms", TermsOfService],
  ] as const)(
    "uses the current date, host, contact link and source-retention disclosure in %s",
    (_name, Document) => {
      const { container } = render(<Document />);
      const article = container.querySelector("article")!;
      expect(within(article).getByText("December 25, 2026")).toHaveAttribute(
        "dateTime",
        "2026-12-25",
      );
      expect(article.textContent).toContain("gitvision.vercel.app");
      expect(article.textContent).not.toContain("gitvision.com");
      expect(article.textContent).not.toContain("</p>");
      expect(article.textContent).toMatch(
        /(?:stored until|remains stored until) you delete the project or your account/,
      );
      expect(article.textContent).toMatch(
        /does not (?:offer|currently provide) (?:a )?per-user GitHub repository authorization/,
      );
      expect(
        within(article).getByRole("link", { name: "work.xyz.09@gmail.com" }),
      ).toHaveAttribute("href", "mailto:work.xyz.09@gmail.com");
      expect(container.querySelectorAll("main")).toHaveLength(1);
    },
  );
});
