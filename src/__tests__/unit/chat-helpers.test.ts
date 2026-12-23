import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatChatPreview } from "@/src/features/chat/lib/preview";
import {
  getDateGroupLabel,
  groupChatsByDate,
} from "@/src/features/chat/lib/date-groups";
import {
  fetchEmbeddingStatus,
  getCachedEmbeddingStatus,
  invalidateEmbeddingStatus,
} from "@/src/features/chat/lib/embedding-cache";
import {
  consumePendingChatPrompt,
  readLastProjectId,
  stashPendingChatPrompt,
  writeLastProjectId,
} from "@/src/features/chat/lib/pending-prompt";

describe("formatChatPreview", () => {
  it("returns empty string for null/undefined/whitespace", () => {
    expect(formatChatPreview(null)).toBe("");
    expect(formatChatPreview(undefined)).toBe("");
    expect(formatChatPreview("   \n\t  ")).toBe("");
  });

  it("strips boilerplate assistant openings and markdown syntax", () => {
    const raw =
      "AI: Based on the codebase provided in `src/auth`, **authentication** uses [Clerk](https://clerk.com) middleware.";
    expect(formatChatPreview(raw)).toBe(
      "Authentication uses Clerk middleware.",
    );
  });

  it("strips stacked filler prefixes", () => {
    const raw =
      "Sure! Based on the provided code context, the router lives in app/api/chat/route.ts.";
    expect(formatChatPreview(raw)).toBe(
      "The router lives in app/api/chat/route.ts.",
    );
  });

  it("strips 3+ stacked prefixes and preserves snake_case identifiers", () => {
    const raw =
      "AI: Sure! Based on the codebase provided in `src/db`, **`user_id`** joins `project_chats.user_id` and _properly_ filters `updated_at`.";
    expect(formatChatPreview(raw)).toBe(
      "User_id joins project_chats.user_id and properly filters updated_at.",
    );
  });

  it("strips fenced code markers, headings, and truncates cleanly", () => {
    const raw =
      "## Architecture\n```ts\nconst x = 1;\n```\nThis service validates ownership before charging credits and streaming responses to the client over SSE.";
    const formatted = formatChatPreview(raw, { maxLength: 60 });
    expect(formatted).not.toContain("```");
    expect(formatted).not.toContain("##");
    expect(formatted.length).toBeLessThanOrEqual(61);
    expect(formatted.endsWith("…")).toBe(true);
  });
});

describe("date-groups", () => {
  const now = new Date("2026-12-23T15:00:00.000Z");

  it("buckets dates into Today, Yesterday, Last 7 days, and Earlier", () => {
    expect(
      getDateGroupLabel("2026-12-23T01:00:00.000Z", now, { useUtc: true }),
    ).toBe("Today");
    expect(
      getDateGroupLabel("2026-12-22T23:59:59.000Z", now, { useUtc: true }),
    ).toBe("Yesterday");
    expect(
      getDateGroupLabel("2026-12-18T12:00:00.000Z", now, { useUtc: true }),
    ).toBe("Last 7 days");
    expect(
      getDateGroupLabel("2026-12-10T12:00:00.000Z", now, { useUtc: true }),
    ).toBe("Earlier");
  });

  it("handles invalid dates gracefully and omits empty buckets", () => {
    const grouped = groupChatsByDate(
      [
        { id: "1", updatedAt: "2026-12-23T10:00:00.000Z" },
        { id: "2", updatedAt: "not-a-date" },
      ],
      now,
      { useUtc: true },
    );
    expect(grouped.map((g) => g.label)).toEqual(["Today", "Earlier"]);
  });
});

describe("embedding-cache", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    invalidateEmbeddingStatus("p1");
    invalidateEmbeddingStatus("p2");
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("caches non-processing snapshots and invalidates on demand", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "completed",
        progress: 100,
        indexedFileCount: 10,
        totalFileCount: 10,
      }),
    });

    const first = await fetchEmbeddingStatus("p1");
    const second = await fetchEmbeddingStatus("p1");

    expect(first?.status).toBe("completed");
    expect(second?.status).toBe("completed");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    invalidateEmbeddingStatus("p1");
    expect(getCachedEmbeddingStatus("p1")).toBeNull();

    await fetchEmbeddingStatus("p1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not cache processing status so live progress stays fresh", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "processing",
        progress: 40,
        indexedFileCount: 4,
        totalFileCount: 10,
      }),
    });

    await fetchEmbeddingStatus("p2");
    expect(getCachedEmbeddingStatus("p2")).toBeNull();
  });
});

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe("pending-prompt and last-project helpers", () => {
  beforeEach(() => {
    Object.defineProperty(window, "sessionStorage", {
      value: createMemoryStorage(),
      configurable: true,
    });
    Object.defineProperty(window, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
    });
  });

  it("consumes a stashed prompt exactly once", () => {
    expect(stashPendingChatPrompt("chat-1", "  Explain auth  ")).toBe(true);
    expect(consumePendingChatPrompt("chat-1")).toBe("Explain auth");
    expect(consumePendingChatPrompt("chat-1")).toBeNull();
  });

  it("stores and clears last selected project id", () => {
    expect(readLastProjectId()).toBeNull();
    writeLastProjectId("proj-123");
    expect(readLastProjectId()).toBe("proj-123");
    writeLastProjectId("");
    expect(readLastProjectId()).toBeNull();
  });
});
