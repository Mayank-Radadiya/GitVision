import { describe, expect, it, vi } from "vitest";

let mockCountValue: unknown = "0";
let resetCalled = false;

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async () => [{ count: mockCountValue }],
      }),
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          resetCalled = true;
          return [];
        },
      }),
    }),
  },
}));

import { repairEmptyIndex } from "@/src/lib/indexing-state";
import {
  formatRetrievedContext,
  reRankResults,
  type SearchResult,
} from "@/src/features/rag/services/vector-search";

describe("repairEmptyIndex bigint string coercion", () => {
  it("repairs a project when Postgres COUNT(*) returns string '0'", async () => {
    mockCountValue = "0";
    resetCalled = false;
    const repaired = await repairEmptyIndex("proj-1");
    expect(repaired).toBe(true);
    expect(resetCalled).toBe(true);
  });

  it("does not repair when embeddings exist (string '12')", async () => {
    mockCountValue = "12";
    resetCalled = false;
    const repaired = await repairEmptyIndex("proj-1");
    expect(repaired).toBe(false);
    expect(resetCalled).toBe(false);
  });
});

describe("reRankResults RRF preservation and honest similarity", () => {
  it("keeps sparse-only RRF hits ahead of low-consensus dense hits and does not inflate similarity above 1", () => {
    const results: SearchResult[] = [
      {
        id: "sparse-win",
        filePath: "src/auth.ts",
        chunkContent: "export const SECRET_HEADER = 'x-auth';",
        chunkIndex: 0,
        tokenCount: 10,
        similarity: 0.3,
        rrfScore: 0.032,
      },
      {
        id: "dense-only",
        filePath: "src/misc.ts",
        chunkContent: "unrelated helper function",
        chunkIndex: 0,
        tokenCount: 10,
        similarity: 0.9,
        rrfScore: 0.015,
      },
    ];

    const ranked = reRankResults(results, "auth SECRET_HEADER", 2);
    expect(ranked[0].id).toBe("sparse-win");
    expect(ranked[0].similarity).toBe(0.3);
    expect(ranked[1].similarity).toBe(0.9);
  });

  it("clamps displayed similarity to 0-100% in formatRetrievedContext", () => {
    const formatted = formatRetrievedContext([
      {
        id: "1",
        filePath: "a.ts",
        chunkContent: "const a = 1;",
        chunkIndex: 0,
        tokenCount: 5,
        similarity: 1.45,
      },
      {
        id: "2",
        filePath: "b.ts",
        chunkContent: "const b = 2;",
        chunkIndex: 0,
        tokenCount: 5,
        similarity: -0.2,
      },
    ]);

    expect(formatted).toContain("Similarity: 100.0%");
    expect(formatted).toContain("Similarity: 0.0%");
  });
});
