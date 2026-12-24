import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ActivityChart } from "@/features/projects/components/project-view/charts/activity-chart";
const series = [
  { date: "2026-10-01", commits: 0 },
  { date: "2026-10-02", commits: 12 },
  { date: "2026-10-03", commits: 6 },
];
afterEach(cleanup);
describe("daily activity chart", () => {
  it("renders a smooth area/line series with ordered coordinates within the plot bounds and a dashed prior line", () => {
    const { container } = render(
      <ActivityChart
        series={series}
        prior={series.map((p) => ({ ...p, commits: 3 }))}
      />,
    );
    const current = container.querySelector('path[data-series="current"]');
    expect(current).not.toBeNull();
    const d = current!.getAttribute("d") ?? "";
    const coords = [...d.matchAll(/(?:^M| )([\d.]+),([\d.]+)(?= C|$)/g)].map(
      (match) => ({ x: Number(match[1]), y: Number(match[2]) }),
    );
    expect(coords).toHaveLength(3);
    // Screen y grows downward: 12 commits sits higher (smaller y) than 6, which sits higher than 0.
    expect(coords[1]!.y).toBeLessThan(coords[2]!.y);
    expect(coords[2]!.y).toBeLessThan(coords[0]!.y);
    for (const point of coords) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(640);
    }
    // Flat theme-token fill only — no decorative SVG gradients.
    expect(container.querySelector("linearGradient")).toBeNull();
    expect(
      container.querySelector('path[stroke-dasharray="3 3"]'),
    ).not.toBeNull();
    expect(screen.getByRole("img")).toHaveAccessibleName(
      /18 commits across 3 days/,
    );
  });
  it("announces the selected day through keyboard navigation, including zero-count days", () => {
    render(<ActivityChart series={series} />);
    const chart = screen.getByRole("group");
    fireEvent.focus(chart);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Oct 3, 2026 UTC: 6 commits",
    );
    fireEvent.keyDown(chart, { key: "Home" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Oct 1, 2026 UTC: 0 commits",
    );
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Oct 2, 2026 UTC: 12 commits",
    );
    fireEvent.keyDown(chart, { key: "End" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Oct 3, 2026 UTC: 6 commits",
    );
  });
});
