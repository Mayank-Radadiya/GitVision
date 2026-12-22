import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("src/lib/gemini lazy initialization", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    vi.resetModules();
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  it("imports cleanly without GEMINI_API_KEY and throws only when invoked", async () => {
    const mod = await import("@/src/lib/gemini");
    await expect(mod.aISummariesCommit("diff --git a/a b/a")).rejects.toThrow(
      "GEMINI_API_KEY is Missing",
    );
  });
});
