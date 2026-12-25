import { beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import * as tar from "tar-stream";
import { computeHash } from "@/src/features/rag/services/code-chunker";

type FileRow = {
  id: string;
  fileName: string;
  code: string;
  hash: string | null;
  needsEmbedding?: boolean;
};
let files: Map<string, FileRow>;
let batches: number;
let failBatch: number | undefined;
let deletes: number;
const { fetchTarball } = vi.hoisted(() => ({ fetchTarball: vi.fn() }));
vi.mock("@/src/lib/github/client", () => ({
  fetchRepoTarballStream: fetchTarball,
}));
vi.mock("@/src/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/db", () => ({
  db: {
    select: () => {
      const query = {
        from: () => query,
        where: () => query,
        then: (resolve: (rows: FileRow[]) => unknown) =>
          Promise.resolve([...files.values()]).then(resolve),
      };
      return query;
    },
    insert: () => ({
      values: (rows: FileRow[]) => {
        const insert = (replace: boolean) => {
          if (++batches === failBatch) throw new Error("DB unavailable");
          for (const row of rows) {
            const existing = files.get(row.fileName);
            if (!existing)
              files.set(row.fileName, { ...row, id: row.fileName });
            else if (replace)
              files.set(row.fileName, { ...existing, code: row.code });
          }
        };
        return {
          onConflictDoNothing: async () => insert(false),
          onConflictDoUpdate: async () => insert(true),
        };
      },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
    delete: () => ({
      where: async () => {
        deletes++;
      },
    }),
  },
}));

import { getRepositoryFiles } from "@/src/lib/github/services/files";
import { resyncRepositoryFiles } from "@/src/lib/github/services/resync";

async function tarball(entries: Record<string, string>) {
  const pack = tar.pack();
  const chunks: Buffer[] = [];
  const ended = new Promise<Buffer>((resolve) => {
    pack.on("data", (chunk: Buffer) => chunks.push(chunk));
    pack.on("end", () => resolve(gzipSync(Buffer.concat(chunks))));
  });
  for (const [fileName, code] of Object.entries(entries))
    pack.entry({ name: `acme-widget-deadbeef/${fileName}` }, code);
  pack.finalize();
  const body = await ended;
  fetchTarball.mockImplementation(async () => ({
    data: Readable.from([body]),
  }));
}

beforeEach(() => {
  files = new Map();
  batches = 0;
  deletes = 0;
  failBatch = undefined;
  fetchTarball.mockReset();
});
const existing = (fileName: string, code = "export const old = true;") => {
  const row: FileRow = { id: fileName, fileName, code, hash: computeHash(code) };
  files.set(fileName, row);
  return row;
};

describe("partial file import recovery", () => {
  it("retries an initial import after a committed batch without duplicate failures or data loss", async () => {
    await tarball(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          `f${i}.ts`,
          `export const value = ${i};`,
        ]),
      ),
    );
    failBatch = 2;
    await expect(getRepositoryFiles("acme", "widget", "p1")).rejects.toThrow(
      "DB unavailable",
    );
    expect(files.size).toBe(10);
    const first = files.get("f0.ts");
    failBatch = undefined;
    await getRepositoryFiles("acme", "widget", "p1");
    expect(files.size).toBe(12);
    expect(files.get("f0.ts")).toEqual(first);
  });

  it("requeues unchanged nonempty source when a partial import never produced embeddings", async () => {
    const row = existing("a.ts");
    row.needsEmbedding = true;
    await tarball({ "a.ts": row.code });
    const result = await resyncRepositoryFiles("acme", "widget", "p1");
    expect(result.changedFileIds).toEqual(["a.ts"]);
    expect(result.unchanged).toBe(0);
  });

  it.each([
    ["oversized", "x".repeat(1_000_001)],
    ["binary", "binary\0data"],
  ])(
    "preserves valid existing rows and disables pruning when a file becomes %s",
    async (_kind, content) => {
      const old = existing("a.ts");
      existing("keep.ts");
      await tarball({ "a.ts": content });
      const result = await resyncRepositoryFiles("acme", "widget", "p1");
      expect(result.truncated).toBe(true);
      expect(result.removed).toBe(0);
      expect(deletes).toBe(0);
      expect(files.get("a.ts")).toEqual(old);
      expect(files.has("keep.ts")).toBe(true);
    },
  );
});
