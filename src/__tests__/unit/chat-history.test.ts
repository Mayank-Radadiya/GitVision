import { beforeEach, describe, expect, it, vi } from "vitest";

let mockRows: Array<{ id: string; role: string; content: string }> = [];
let shouldThrow = false;

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => {
              if (shouldThrow) throw new Error("DB unavailable");
              return mockRows;
            },
          }),
        }),
      }),
    }),
  },
}));

vi.mock("@/src/lib/logger", () => ({
  logger: {
    error: () => undefined,
    warn: () => undefined,
    info: () => undefined,
    debug: () => undefined,
  },
}));

import { getRecentChatHistoryForContext } from "@/src/shared/lib/chat-history";

beforeEach(() => {
  mockRows = [];
  shouldThrow = false;
});

describe("getRecentChatHistoryForContext", () => {
  it("returns 'No previous conversation.' when empty", async () => {
    expect(await getRecentChatHistoryForContext("c1")).toBe(
      "No previous conversation.",
    );
  });

  it("never leaks error prose into the prompt when the DB fails", async () => {
    shouldThrow = true;
    expect(await getRecentChatHistoryForContext("c1")).toBe(
      "No previous conversation.",
    );
  });

  it("keeps the NEWEST messages when trimming to a token budget", async () => {
    // Newest-first order as returned by ORDER BY created_at DESC, id DESC
    mockRows = [
      { id: "m3", role: "assistant", content: "newest reply" },
      { id: "m2", role: "user", content: "recent question" },
      { id: "m1", role: "user", content: "old message ".repeat(40) },
    ];

    const history = await getRecentChatHistoryForContext("c1", 6, 20);

    expect(history).toContain("recent question");
    expect(history).toContain("newest reply");
    expect(history).not.toContain("old message");
    expect(history.indexOf("recent question")).toBeLessThan(
      history.indexOf("newest reply"),
    );
  });

  it("excludes the trailing user message when requested on regenerate", async () => {
    mockRows = [
      { id: "m3", role: "user", content: "How does auth work?" },
      { id: "m2", role: "assistant", content: "Previous answer" },
      { id: "m1", role: "user", content: "Initial question" },
    ];

    const history = await getRecentChatHistoryForContext("c1", 4, undefined, {
      excludeLatestUserContent: "How does auth work?",
    });

    expect(history).toContain("Initial question");
    expect(history).toContain("Previous answer");
    expect(history).not.toContain("How does auth work?");
  });
});
