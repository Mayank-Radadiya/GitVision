import { beforeEach, describe, expect, it, vi } from "vitest";

let mockProjectFileRows: unknown[] = [];

vi.mock("@clerk/nextjs/server", async () => {
  const actual = await vi.importActual<typeof import("@clerk/nextjs/server")>(
    "@clerk/nextjs/server",
  );
  return { ...actual, auth: async () => ({ userId: "user_1" }) };
});

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  const thenable = (rows: unknown[]) => {
    const builder: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(rows).then(resolve),
    };
    for (const method of ["select", "from", "where", "limit", "orderBy"]) {
      builder[method] = () => builder;
    }
    return builder;
  };
  return {
    db: {
      select: () => ({
        from: (table: unknown) =>
          table === schema.projectTables
            ? thenable([{ ownerId: "user_1" }])
            : thenable(mockProjectFileRows),
      }),
    },
  };
});

vi.mock("@/src/lib/inngest/client", () => ({ inngest: { send: async () => {} } }));
vi.mock("@/src/lib/credits", () => ({
  spendCredits: async () => 0,
  PROJECT_CREATION_COST: 10,
  COMMIT_SUMMARY_COST: 1,
}));
vi.mock("@/src/lib/github", () => ({
  createNewProject: async () => ({}),
  getAiSummaryOfCommit: async () => "",
  syncIssuesAndComments: async () => ({ issues: 0, pullRequests: 0 }),
}));

import { createCallerFactory } from "@/src/lib/trpc/init";
import { projectRouter } from "@/src/features/dashboard/server/router/project";
import {
  clearFileContentMetaCache,
  getCachedFileContentMeta,
  getFileContentMetaCacheSize,
  setCachedFileContentMeta,
} from "@/src/features/projects/hooks/use-project";
import { getHighlightCacheKey } from "@/src/features/projects/components/project-view/code-viewer/highlight";
import type { FileContentMeta } from "@/src/features/dashboard/server/router/services/projectService";

const caller = createCallerFactory(projectRouter)({
  userId: "user_1",
  req: undefined,
  requestId: "req_1",
});

const PROJECT_A = "11111111-1111-4111-8111-111111111111";
const PROJECT_B = "22222222-2222-4222-8222-222222222222";
const FILE_ID = "44444444-4444-4444-8444-444444444444";

function makeMeta(id: string, path = `/src/${id}.ts`): FileContentMeta {
  return {
    id,
    path,
    language: "typescript",
    content: `export const id = "${id}";`,
    bytes: 28,
    lines: 1,
    maxLineLength: 28,
    hash: null,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    isBinary: false,
    isTruncated: false,
  };
}

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return (error as { code?: string }).code ?? "<threw>";
  }
  return "<resolved>";
}

describe("getFileContentMeta input validation", () => {
  beforeEach(() => {
    mockProjectFileRows = [];
  });

  it("accepts valid UUIDs and rejects malformed ones", async () => {
    expect(
      await codeOf(() =>
        caller.getFileContentMeta({ projectId: PROJECT_A, fileId: FILE_ID }),
      ),
    ).not.toBe("BAD_REQUEST");

    expect(
      await codeOf(() =>
        caller.getFileContentMeta({ projectId: "bad-id", fileId: FILE_ID }),
      ),
    ).toBe("BAD_REQUEST");

    expect(
      await codeOf(() =>
        caller.getFileContentMeta({ projectId: PROJECT_A, fileId: "../secret" }),
      ),
    ).toBe("BAD_REQUEST");
  });

  it("returns empty content for binary files containing null bytes", async () => {
    mockProjectFileRows = [
      {
        id: FILE_ID,
        fileName: "assets/data.txt",
        code: "hello\u0000world",
        hash: "abc",
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ];

    const meta = await caller.getFileContentMeta({
      projectId: PROJECT_A,
      fileId: FILE_ID,
    });
    expect(meta.isBinary).toBe(true);
    expect(meta.isTruncated).toBe(false);
    expect(meta.content).toBe("");
    expect(meta.lines).toBe(0);
  });

  it("truncates multi-byte UTF-8 files cleanly at byte boundary without splitting code points", async () => {
    // Each emoji is 4 UTF-8 bytes and 2 UTF-16 code units.
    // 250_005 * 4 = 1_000_020 bytes (> 1_000_000), while string length is only 500_010!
    // Slicing by UTF-16 code units would fail to truncate or exceed 1_000_000 UTF-8 bytes.
    const raw = "a" + "😀".repeat(250_005);
    mockProjectFileRows = [
      {
        id: FILE_ID,
        fileName: "docs/emoji.txt",
        code: raw,
        hash: "emoji",
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ];

    const meta = await caller.getFileContentMeta({
      projectId: PROJECT_A,
      fileId: FILE_ID,
    });
    expect(meta.isBinary).toBe(false);
    expect(meta.isTruncated).toBe(true);
    expect(meta.bytes).toBe(Buffer.byteLength(raw, "utf8"));
    expect(Buffer.byteLength(meta.content, "utf8")).toBeLessThanOrEqual(
      1_000_000,
    );
    expect(meta.content).not.toContain("\uFFFD");
    // Ensure no lone UTF-16 surrogates remain at the boundary.
    const lastCode = meta.content.charCodeAt(meta.content.length - 1);
    expect(lastCode >= 0xd800 && lastCode <= 0xdbff).toBe(false);
  });
});

describe("highlight cache key hashing", () => {
  it("produces compact fixed-shape keys instead of embedding raw source text", () => {
    const huge = "const x = 1;\n".repeat(10_000);
    const key = getHighlightCacheKey("github-dark", "typescript", huge);
    expect(key.length).toBeLessThan(128);
    expect(key).not.toContain("const x = 1;");
    expect(key).toBe(getHighlightCacheKey("github-dark", "typescript", huge));
    expect(key).not.toBe(
      getHighlightCacheKey("github-dark", "typescript", huge + " "),
    );
  });
});

describe("file content metadata LRU cache", () => {
  beforeEach(() => {
    clearFileContentMetaCache();
  });

  it("evicts the least recently used entry when exceeding capacity", () => {
    for (let i = 0; i < 60; i++) {
      setCachedFileContentMeta(PROJECT_A, `f-${i}`, "v1", makeMeta(`f-${i}`));
    }
    expect(getFileContentMetaCacheSize()).toBe(60);

    // Touch f-0 so f-1 becomes the least recently used entry.
    expect(getCachedFileContentMeta(PROJECT_A, "f-0", "v1")?.id).toBe("f-0");

    setCachedFileContentMeta(PROJECT_A, "f-60", "v1", makeMeta("f-60"));
    expect(getFileContentMetaCacheSize()).toBe(60);
    expect(getCachedFileContentMeta(PROJECT_A, "f-0", "v1")?.id).toBe("f-0");
    expect(getCachedFileContentMeta(PROJECT_A, "f-1", "v1")).toBeUndefined();
  });

  it("clears only the invalidated project scope on resync", () => {
    setCachedFileContentMeta(PROJECT_A, "a1", "v1", makeMeta("a1"));
    setCachedFileContentMeta(PROJECT_B, "b1", "v1", makeMeta("b1"));

    clearFileContentMetaCache(PROJECT_A);

    expect(getCachedFileContentMeta(PROJECT_A, "a1", "v1")).toBeUndefined();
    expect(getCachedFileContentMeta(PROJECT_B, "b1", "v1")?.id).toBe("b1");
  });
});
