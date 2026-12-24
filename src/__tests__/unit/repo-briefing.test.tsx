import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { cleanup, fireEvent, render as rtlRender, screen } from "@testing-library/react";
import RepoBriefingSection from "@/src/features/projects/components/project-view/overview/repo-briefing";
import type { RepoBriefing } from "@/db/schema";

const render = (props: {
  briefing: RepoBriefing | null;
  embeddingStatus: string | null;
}) => renderToStaticMarkup(createElement(RepoBriefingSection, props));

const BRIEFING: RepoBriefing = {
  summary: "A RAG chat app over indexed GitHub repositories.",
  description: "RAG chat over GitHub repositories.",
  techStack: ["Next.js", "Drizzle ORM"],
  keyComponents: [
    {
      name: "Ingestion pipeline",
      role: "Indexes repository files.",
      paths: ["src/lib/inngest/functions.ts"],
    },
  ],
  architecture: "Files are embedded, then retrieved on each question.",
};

describe("RepoBriefingSection", () => {
  it("renders the summary, tech stack, components and architecture when present", () => {
    const html = render({ briefing: BRIEFING, embeddingStatus: "completed" });

    expect(html).toContain(BRIEFING.summary);
    expect(html).toContain(BRIEFING.architecture);
    expect(html).toContain("Next.js");
    expect(html).toContain("Drizzle ORM");
    expect(html).toContain("Ingestion pipeline");
    expect(html).toContain("src/lib/inngest/functions.ts");
  });

  it("tells a user mid-index that the briefing is still being written", () => {
    const html = render({ briefing: null, embeddingStatus: "processing" });

    expect(html).toContain("is being prepared");
    expect(html).not.toContain("No repository briefing yet");
  });

  it("distinguishes a finished project with no briefing from one still indexing", () => {
    const html = render({ briefing: null, embeddingStatus: "completed" });

    expect(html).toContain("No repository briefing yet");
    expect(html).not.toContain("being prepared");
  });

  it("explains a missing briefing when indexing itself failed", () => {
    const html = render({ briefing: null, embeddingStatus: "failed" });

    expect(html).toContain("Repository briefing unavailable");
    expect(html).toContain("Indexing did not complete");
    expect(html).not.toContain("No repository briefing yet");
  });

  it("treats an unrecognised status as a genuine absence rather than a wait", () => {
    const html = render({ briefing: null, embeddingStatus: "queued" });

    expect(html).toContain("No repository briefing yet");
    expect(html).not.toContain("being prepared");
  });

  it("omits the tech stack section entirely when the model returned none", () => {
    const html = render({
      briefing: { ...BRIEFING, techStack: [], keyComponents: [] },
      embeddingStatus: "completed",
    });

    expect(html).toContain(BRIEFING.summary);
    expect(html).not.toContain("Technology stack");
    expect(html).not.toContain("Main contracts &amp; modules");
  });

  it("renders clickable file:line citations for entry points, modules, and key files", () => {
    const onOpenFile = vi.fn();
    rtlRender(
      <RepoBriefingSection
        briefing={{
          ...BRIEFING,
          purpose: "Serves AI-grounded Q&A for GitHub repositories.",
          entryPoints: [
            {
              label: "project.getDetails",
              path: "src/router/project.ts",
              line: 77,
              endLine: 82,
            },
          ],
          citations: [{ path: "db/schema.ts", line: 158 }],
        }}
        embeddingStatus="completed"
        onOpenFile={onOpenFile}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open src/router/project.ts, lines 77 to 82 in Files",
      }),
    );
    expect(onOpenFile).toHaveBeenCalledWith("src/router/project.ts", 77, 82);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open db/schema.ts, line 158 in Files",
      }),
    );
    expect(onOpenFile).toHaveBeenCalledWith("db/schema.ts", 158, undefined);
    cleanup();
  });

  it("renders error state with retry callback when briefing loading fails", () => {
    const onRetry = vi.fn();
    rtlRender(
      <RepoBriefingSection
        briefing={null}
        embeddingStatus="completed"
        hasFailed
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Repository brief couldn’t be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
    cleanup();
  });

  it("handles a briefing missing summary without throwing and treats an empty briefing as absent", () => {
    const missingSummary = {
      purpose: "Tracks vault positions.",
      description: "",
      techStack: [],
      keyComponents: [],
      architecture: "",
    } as unknown as RepoBriefing;
    rtlRender(
      <RepoBriefingSection
        briefing={missingSummary}
        embeddingStatus="completed"
      />,
    );
    expect(screen.getByText("Tracks vault positions.")).toBeVisible();
    cleanup();

    const emptyHtml = render({
      briefing: {
        summary: "   ",
        description: "",
        techStack: [],
        keyComponents: [],
        architecture: "",
      },
      embeddingStatus: "completed",
    });
    expect(emptyHtml).toContain("No repository briefing yet");
    expect(emptyHtml).not.toContain("AI generated");
  });
});
