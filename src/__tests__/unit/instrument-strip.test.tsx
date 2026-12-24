// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import InstrumentStrip from "@/features/projects/components/project-view/code-viewer/instrument-strip";
import { formatViewerStrip } from "@/features/projects/components/project-view/code-viewer/file-stats";
import type { IndexedFileSummary } from "@/features/projects/components/project-view/code-viewer/utils";

afterEach(cleanup);

const summary: IndexedFileSummary = {
  stored: 42,
  indexed: 20,
  skipped: 2,
  notIndexed: 22,
  chunks: 120,
  tokens: 15_000,
  lines: 4_200,
  bytes: 120_000,
};

describe("InstrumentStrip", () => {
  it("renders raw stored file caption as the sole /^\\d+ files?$/ match", () => {
    const strip = formatViewerStrip(summary, {
      status: "completed",
      repoFileCount: 50,
      estimatedTokens: 1000,
    });
    render(
      <InstrumentStrip
        strip={strip}
        summary={summary}
        status="completed"
        progress={100}
        onShowRightPanel={() => {}}
      />,
    );
    const matches = screen.getAllByText(/^\d+ files?$/);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.textContent).toBe("42 files");
  });

  it("shows progressbar while processing and hides it on failed/partial status", () => {
    const strip = formatViewerStrip(summary, {
      status: "processing",
      repoFileCount: 50,
      estimatedTokens: 1000,
    });
    const { rerender } = render(
      <InstrumentStrip
        strip={strip}
        summary={summary}
        status="processing"
        progress={60}
        onShowRightPanel={() => {}}
      />,
    );
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "60",
    );

    rerender(
      <InstrumentStrip
        strip={strip}
        summary={summary}
        status="failed"
        progress={60}
        onShowRightPanel={() => {}}
      />,
    );
    expect(screen.queryByRole("progressbar")).toBeNull();

    rerender(
      <InstrumentStrip
        strip={strip}
        summary={summary}
        status="partial"
        progress={60}
        onShowRightPanel={() => {}}
      />,
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
