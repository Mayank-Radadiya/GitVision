import { beforeEach, describe, expect, it, vi } from "vitest";

type Condition = {
  kind: string;
  column?: string;
  value?: unknown;
  terms?: Condition[];
};
let row: Record<string, unknown>;
const names: Record<string, string> = {
  embeddingStatus: "embedding_status",
  embeddingClaimId: "embedding_claim_id",
  embeddingProgress: "embedding_progress",
  embeddingError: "embedding_error",
  indexedFileCount: "indexed_file_count",
  totalFileCount: "total_file_count",
};

vi.mock("drizzle-orm", async (original) => ({
  ...(await original<typeof import("drizzle-orm")>()),
  eq: (column: { name: string }, value: unknown) => ({
    kind: "eq",
    column: column.name,
    value,
  }),
  ne: (column: { name: string }, value: unknown) => ({
    kind: "ne",
    column: column.name,
    value,
  }),
  and: (...terms: Condition[]) => ({ kind: "and", terms }),
  or: (...terms: Condition[]) => ({ kind: "or", terms }),
  isNull: (column: { name: string }) => ({ kind: "null", column: column.name }),
}));

function matches(condition: Condition): boolean {
  if (condition.kind === "and") return condition.terms!.every(matches);
  if (condition.kind === "or") return condition.terms!.some(matches);
  if (condition.kind === "null") return row[condition.column!] == null;
  if (condition.kind === "eq")
    return row[condition.column!] === condition.value;
  if (condition.kind === "ne")
    return row[condition.column!] !== condition.value;
  throw new Error(`Unsupported condition ${condition.kind}`);
}

vi.mock("@/db", () => ({
  db: {
    update: () => {
      let update: Record<string, unknown>;
      let condition: Condition;
      const apply = () => {
        if (!matches(condition)) return [];
        for (const [key, value] of Object.entries(update)) {
          if (value !== undefined) row[names[key] ?? key] = value;
        }
        return [{ id: row.id }];
      };
      const builder = {
        set: (values: Record<string, unknown>) => {
          update = values;
          return builder;
        },
        where: (value: Condition) => {
          condition = value;
          return builder;
        },
        returning: () => Promise.resolve(apply()),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(apply()).then(resolve),
      };
      return builder;
    },
  },
}));

import {
  claimIndexing,
  resetIndexing,
  completeIndexing,
  partiallyCompleteIndexing,
  failIndexing,
  failAbandonedIndexing,
  publishIndexingScope,
  publishIndexingProgress,
} from "@/src/lib/indexing-state";

beforeEach(() => {
  row = { id: "p1", embedding_status: "pending", embedding_claim_id: null };
});
const outcome = { indexedFileCount: 99, estimatedTokens: 400 };

describe("per-run indexing claims", () => {
  it.each([
    ["scope", () => publishIndexingScope("p1", 99, "old")],
    [
      "progress",
      () =>
        publishIndexingProgress(
          "p1",
          { percent: 99, indexedFileCount: 99 },
          "old",
        ),
    ],
    ["complete", () => completeIndexing("p1", outcome, "old")],
    [
      "partial",
      () => partiallyCompleteIndexing("p1", outcome, "capped", "old"),
    ],
    ["failure", () => failIndexing("p1", "old failed", undefined, "old")],
  ])(
    "rejects stale %s writes after cancel and retry",
    async (_name, settle) => {
      expect(await claimIndexing("p1", "old")).toBe(true);
      await resetIndexing("p1");
      expect(await claimIndexing("p1", "new")).toBe(true);
      await publishIndexingScope("p1", 10, "new");
      await publishIndexingProgress(
        "p1",
        { percent: 20, indexedFileCount: 2 },
        "new",
      );
      const active = { ...row };
      await settle();
      expect(row).toEqual(active);
      await completeIndexing(
        "p1",
        { indexedFileCount: 10, estimatedTokens: 100 },
        "new",
      );
      expect(row.embedding_status).toBe("completed");
    },
  );

  it("can reclaim the same run when Prepare retries after a failed DB read", async () => {
    expect(await claimIndexing("p1", "same-run")).toBe(true);
    expect(await claimIndexing("p1", "same-run")).toBe(true);
    expect(await claimIndexing("p1", "other-run")).toBe(false);
  });

  it("rejects writes without a token and does not fail a newer completed index", async () => {
    await claimIndexing("p1", "new");
    await completeIndexing("p1", outcome);
    expect(row.embedding_status).toBe("processing");
    await completeIndexing("p1", outcome, "new");
    await failAbandonedIndexing("p1", "old setup failed");
    expect(row.embedding_status).toBe("completed");
  });
});
