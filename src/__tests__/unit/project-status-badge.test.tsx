import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ProjectStatusBadge,
  SYNC_STATUS_TONE_CLASSES,
} from "@/src/features/projects/components/project-view/project-status-badge";
import { describeSyncFreshness } from "@/src/features/projects/components/project-view/overview/repo-vitals";
import { resolveProjectSyncStatus } from "@/src/lib/project-status";

const NOW = new Date("2026-06-15T12:00:00Z");

describe("ProjectStatusBadge", () => {
  it("renders all five sync statuses with unambiguous labels and semantic tones", () => {
    const cases = [
      {
        props: {
          syncStatus: "ready",
          lastSyncedAt: new Date(NOW.getTime() - 10 * 60_000),
          now: NOW,
        },
        status: "ready",
        label: "Synced just now",
        toneToken: "text-gv-moss",
      },
      {
        props: {
          syncStatus: "queued",
          lastSyncedAt: null,
          now: NOW,
        },
        status: "queued",
        label: "Sync queued",
        toneToken: "text-muted-foreground",
      },
      {
        props: {
          syncStatus: "syncing",
          lastSyncedAt: null,
          now: NOW,
        },
        status: "syncing",
        label: "Syncing",
        toneToken: "text-[var(--ws-accent-text)]",
      },
      {
        props: {
          syncStatus: "ready",
          lastSyncedAt: new Date(NOW.getTime() - 45 * 24 * 3_600_000),
          now: NOW,
        },
        status: "stale",
        label: "Stale · last mo.",
        toneToken: "text-gv-amber",
      },
      {
        props: {
          syncStatus: "failed",
          lastSyncedAt: new Date(NOW.getTime() - 2 * 3_600_000),
          lastSyncError: "GitHub rate limit exceeded",
          now: NOW,
        },
        status: "failed",
        label: "Sync failed",
        toneToken: "text-gv-ember",
      },
    ] as const;

    for (const c of cases) {
      const { unmount } = render(<ProjectStatusBadge {...c.props} />);
      const badge = screen.getByText(c.label);
      expect(badge).toHaveAttribute("data-sync-status", c.status);
      expect(badge.className).toContain(c.toneToken);
      expect(SYNC_STATUS_TONE_CLASSES[c.status].text).toBe(c.toneToken);
      unmount();
    }
  });

  it("renders inline variant with the exact same label and status attribute", () => {
    const lastSyncedAt = new Date(NOW.getTime() - 3 * 24 * 3_600_000);
    render(
      <ProjectStatusBadge
        variant="inline"
        syncStatus="ready"
        lastSyncedAt={lastSyncedAt}
        now={NOW}
      />,
    );

    const resolved = resolveProjectSyncStatus({
      syncStatus: "ready",
      lastSyncedAt,
      now: NOW,
    });
    const el = screen.getByText(resolved.label).closest("[data-sync-status]");
    expect(el).toHaveAttribute("data-sync-status", "ready");
    expect(el).toHaveAttribute("title", resolved.detail);
  });

  it("never emits 'Stale · —' when lastSyncedAt is null", () => {
    const { rerender } = render(
      <ProjectStatusBadge
        syncStatus="ready"
        lastSyncedAt={null}
        createdAt={new Date(NOW.getTime() - 2 * 3_600_000)}
        now={NOW}
      />,
    );
    expect(screen.getByText("Not synced yet")).toHaveAttribute(
      "data-sync-status",
      "queued",
    );
    expect(screen.queryByText(/Stale · —/)).not.toBeInTheDocument();

    rerender(
      <ProjectStatusBadge
        syncStatus="ready"
        lastSyncedAt={null}
        createdAt={new Date(NOW.getTime() - 48 * 3_600_000)}
        now={NOW}
      />,
    );
    expect(screen.getByText("Not synced yet")).toHaveAttribute(
      "data-sync-status",
      "stale",
    );
    expect(screen.queryByText(/Stale · —/)).not.toBeInTheDocument();
  });

  it("keeps describeSyncFreshness aligned with ProjectStatusBadge and resolveProjectSyncStatus", () => {
    const scenarios = [
      { syncStatus: "ready", lastSyncedAt: new Date(NOW.getTime() - 5 * 60_000) },
      { syncStatus: "ready", lastSyncedAt: new Date(NOW.getTime() - 40 * 24 * 3_600_000) },
      { syncStatus: "syncing", lastSyncedAt: null },
      { syncStatus: "queued", lastSyncedAt: null },
      { syncStatus: "failed", lastSyncedAt: null, lastSyncError: "timeout" },
    ];

    for (const s of scenarios) {
      const resolved = resolveProjectSyncStatus({ ...s, now: NOW });
      const freshness = describeSyncFreshness(s.lastSyncedAt, NOW, {
        syncStatus: s.syncStatus,
        lastSyncError: s.lastSyncError,
      });
      expect(freshness.label).toBe(resolved.label);
      expect(freshness.className).toBe(SYNC_STATUS_TONE_CLASSES[resolved.status].text);
    }
  });

  it("avoids bogus relative-time tooltips during SSR before clock mounts", () => {
    const lastSyncedAt = new Date("2026-06-15T10:00:00Z");
    for (const status of ["queued", "syncing", "failed"] as const) {
      const html = renderToStaticMarkup(
        <ProjectStatusBadge
          syncStatus={status}
          lastSyncedAt={lastSyncedAt}
          lastSyncError={status === "failed" ? "GitHub 403" : null}
        />,
      );
      expect(html).not.toMatch(/in \d+\s*(y|yr|year)/i);
      expect(html).not.toMatch(/1970/);
    }
  });
});

function parseHex(hex: string): [number, number, number] {
  const clean = hex.trim().replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function blendRgbaOverHex(rgba: string, bgHex: string): string {
  const m = rgba.match(/rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([0-9.]+)\s*\)/i);
  if (!m) return rgba;
  const [, r, g, b, a] = m;
  const alpha = Number(a);
  const bg = parseHex(bgHex);
  const mixed = [Number(r), Number(g), Number(b)].map((c, i) =>
    Math.round(c * alpha + bg[i]! * (1 - alpha)),
  );
  return `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function blendHexAlphaOverHex(fgHex: string, alpha: number, bgHex: string): string {
  const fg = parseHex(fgHex);
  const bg = parseHex(bgHex);
  const mixed = fg.map((c, i) => Math.round(c * alpha + bg[i]! * (1 - alpha)));
  return `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function extractVars(css: string, selectorRegex: RegExp): Record<string, string> {
  const match = css.match(selectorRegex);
  if (!match?.[1]) throw new Error(`Rule not found: ${selectorRegex}`);
  const vars: Record<string, string> = {};
  for (const m of match[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[m[1]!] = m[2]!.trim();
  }
  return vars;
}

describe("Unified workspace design tokens & WCAG AA contrast", () => {
  const root = process.cwd();
  const globalsCss = readFileSync(join(root, "app/globals.css"), "utf8");
  const overviewCss = readFileSync(
    join(root, "src/features/projects/components/project-view/overview/overview.css"),
    "utf8",
  );

  const lightVars = extractVars(
    globalsCss,
    /\.project-workspace,\s*\.code-view-surface\s*\{([^}]*)\}/,
  );
  const darkOverrides = extractVars(
    globalsCss,
    /\.dark\s+\.project-workspace,\s*\.dark\s+\.code-view-surface\s*\{([^}]*)\}/,
  );
  const darkVars = { ...lightVars, ...darkOverrides };

  it("defines the exact requested dark palette and at most 3 radius tokens", () => {
    expect(darkVars["--gv-bg"]?.toLowerCase()).toBe("#0a0c10");
    expect(darkVars["--gv-surface"]?.toLowerCase()).toBe("#11141b");
    expect(darkVars["--gv-raised"]?.toLowerCase()).toBe("#171b24");
    expect(darkVars["--gv-border"]?.toLowerCase()).toBe("#262d3a");
    expect(darkVars["--gv-text"]?.toLowerCase()).toBe("#e8ebf2");
    expect(darkVars["--gv-muted"]?.toLowerCase()).toBe("#9aa3b5");
    expect(darkVars["--gv-accent"]?.toLowerCase()).toBe("#4c7dff");
    expect(darkVars["--gv-accent-fg"]?.toLowerCase()).toBe("#0a0c10");
    expect(darkVars["--gv-success"]?.toLowerCase()).toBe("#3fcf8e");
    expect(darkVars["--gv-warning"]?.toLowerCase()).toBe("#f2b84b");
    expect(darkVars["--gv-danger"]?.toLowerCase()).toBe("#f0616d");

    const radiusTokens = Object.keys(lightVars).filter((k) =>
      k.startsWith("--gv-radius-"),
    );
    expect(radiusTokens.length).toBeLessThanOrEqual(3);
  });

  it("keeps overview.css free of competing color overrides and decorative gradients", () => {
    expect(overviewCss).not.toMatch(/\.project-overview-theme\s*\{/);
    expect(overviewCss).not.toMatch(/linear-gradient|radial-gradient/i);
    expect(overviewCss).not.toMatch(/backdrop-blur|backdrop-filter/i);
  });

  it("passes WCAG AA (>= 4.5:1) for all dark and light semantic foreground/background pairs", () => {
    for (const [name, vars] of [
      ["dark", darkVars],
      ["light", lightVars],
    ] as const) {
      const surfaces = [vars["--gv-bg"]!, vars["--gv-surface"]!, vars["--gv-raised"]!];
      const fgTokens = [
        "--gv-text",
        "--gv-muted",
        "--gv-subtle",
        "--gv-accent-text",
        "--gv-success",
        "--gv-warning",
        "--gv-danger",
      ];

      for (const fg of fgTokens) {
        for (const bg of surfaces) {
          expect(
            contrastRatio(vars[fg]!, bg),
            `${name} ${fg} (${vars[fg]}) on ${bg}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }

      expect(
        contrastRatio(vars["--gv-accent-fg"]!, vars["--gv-accent"]!),
        `${name} button accent-fg on accent`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(vars["--gv-accent-fg"]!, vars["--gv-accent-hover"]!),
        `${name} button accent-fg on accent-hover`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(vars["--gv-accent-fg"]!, vars["--gv-danger"]!),
        `${name} destructive button fg on danger`,
      ).toBeGreaterThanOrEqual(4.5);

      for (const bg of surfaces) {
        const hoverDanger = blendHexAlphaOverHex(vars["--gv-danger"]!, 0.9, bg);
        expect(
          contrastRatio(vars["--gv-accent-fg"]!, hoverDanger),
          `${name} destructive button hover (90%) on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);

        const softPairs = [
          ["--gv-accent-text", "--ws-accent-soft"],
          ["--gv-success", "--ws-ok-bg"],
          ["--gv-warning", "--ws-warn-bg"],
          ["--gv-danger", "--ws-bad-bg"],
        ] as const;
        for (const [fgKey, softKey] of softPairs) {
          const blended = blendRgbaOverHex(vars[softKey]!, bg);
          expect(
            contrastRatio(vars[fgKey]!, blended),
            `${name} ${fgKey} on ${softKey} over ${bg} (${blended})`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("overrides dark:bg-destructive/60 with solid --destructive in both workspace and code viewer", () => {
    expect(globalsCss).toMatch(
      /\.project-workspace\s+\[data-slot="button"\]\.bg-destructive,[\s\S]*?\.code-view-surface\s+\[data-slot="alert-dialog-action"\]\s*\{[^}]*background-color:\s*var\(--destructive\);[^}]*color:\s*var\(--gv-accent-fg\);/,
    );
  });

  it("wires standalone code viewer header to shared status badges", () => {
    const shell = readFileSync(
      join(root, "src/features/projects/components/code-viewer-detail-shell.tsx"),
      "utf8",
    );
    expect(shell).toContain("ProjectStatusBadge");
    expect(shell).toContain("IndexingStatusBadge");
    expect(shell).not.toMatch(/function StatusBadge\(/);
  });
});
