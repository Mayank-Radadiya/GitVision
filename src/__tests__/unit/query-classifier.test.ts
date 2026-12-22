import { describe, expect, it } from "vitest";
import { classifyQuery } from "@/src/features/rag/services/rag/query-classifier";

describe("classifyQuery", () => {
  it("extracts full relative file paths and config extensions", () => {
    const res = classifyQuery("Explain app/api/chat/route.ts and package.json");
    expect(res.intent).toBe("file-specific");
    expect(res.targets).toEqual(["app/api/chat/route.ts", "package.json"]);
  });

  it("does not misclassify framework names like Next.js or Node.js as repository files", () => {
    const res = classifyQuery("How does Next.js routing work here?");
    expect(res.intent).not.toBe("file-specific");
  });

  it("uses word boundaries for folder matching so 'build' does not trigger 'ui'", () => {
    const res = classifyQuery("Explain how the build files are configured");
    expect(res.targets).not.toContain("ui");
  });

  it("extracts Next.js route group and dynamic segment file paths", () => {
    const res = classifyQuery("Explain app/(main)/chat/[chatId]/page.tsx");
    expect(res.intent).toBe("file-specific");
    expect(res.targets).toEqual(["app/(main)/chat/[chatId]/page.tsx"]);
  });

  it("prefers explicit multi-segment folder paths over broad single-segment targets", () => {
    const res = classifyQuery("List the components in src/features/chat/");
    expect(res.intent).toBe("folder-based");
    expect(res.targets).toEqual(["src/features/chat"]);
  });

  it("detects explicit single-segment folder targets on word boundaries", () => {
    const res = classifyQuery("List the components in src/");
    expect(res.intent).toBe("folder-based");
    expect(res.targets).toContain("components");
    expect(res.targets).toContain("src");
  });

  it("detects dependency and overview intents", () => {
    expect(classifyQuery("Which dependencies does this app use?").intent).toBe(
      "dependency-analysis",
    );
    expect(
      classifyQuery("Summarize what this repository is for").intent,
    ).toBe("project-overview");
  });
});
