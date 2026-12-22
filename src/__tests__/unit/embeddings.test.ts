import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const generateMock = vi.fn();

vi.mock("@openrouter/sdk", () => ({
  OpenRouter: class {
    embeddings = {
      generate: generateMock,
    };
  },
}));

vi.mock("@/src/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  generateEmbedding,
  generateEmbeddingsBatch,
  getOpenRouterClient,
  preprocessCodeForEmbedding,
} from "@/src/features/rag/services/embeddings";

function vec(fill: number): number[] {
  return Array.from({ length: 768 }, (_, i) => (i === 0 ? fill : 0.01));
}

describe("OpenRouter Embeddings Service", () => {
  const originalEnv = process.env.OPENROUTER_API_KEY;

  beforeEach(() => {
    delete process.env.OPENROUTER_API_KEY;
    generateMock.mockReset();
  });

  afterEach(() => {
    if (originalEnv) {
      process.env.OPENROUTER_API_KEY = originalEnv;
    }
  });

  it("should lazy load OpenRouter client and throw error when OPENROUTER_API_KEY is missing upon invocation", () => {
    expect(() => getOpenRouterClient()).toThrow(
      "OPENROUTER_API_KEY environment variable is required",
    );
  });

  it("should return OpenRouter client instance when OPENROUTER_API_KEY is set", () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    const client = getOpenRouterClient();
    expect(client).toBeDefined();
  });

  it("should correctly format code for embedding", () => {
    const code = "console.log('hello');";
    const filePath = "src/index.ts";
    const chunkType = "code";

    const formatted = preprocessCodeForEmbedding(code, filePath, chunkType);
    expect(formatted).toContain("// File: src/index.ts");
    expect(formatted).toContain("// Language: ts");
    expect(formatted).toContain("// Type: code");
    expect(formatted).toContain("console.log('hello');");
  });

  it("returns [] for an empty batch without calling OpenRouter", async () => {
    const out = await generateEmbeddingsBatch([]);
    expect(out).toEqual([]);
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("sends input: string[] in batches of 16 and preserves out-of-order chunk index mapping", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    generateMock
      .mockImplementationOnce(async ({ requestBody }: { requestBody: { input: string[] } }) => {
        expect(requestBody.input).toHaveLength(16);
        return {
          data: requestBody.input
            .map((_, idx) => ({ index: idx, embedding: vec(idx + 1) }))
            .reverse(),
        };
      })
      .mockImplementationOnce(async ({ requestBody }: { requestBody: { input: string[] } }) => {
        expect(requestBody.input).toHaveLength(2);
        return {
          data: [
            { index: 1, embedding: vec(18) },
            { index: 0, embedding: vec(17) },
          ],
        };
      });

    const chunks = Array.from({ length: 18 }, (_, i) => ({
      content: `chunk-${i}`,
      index: i + 10,
    }));

    const out = await generateEmbeddingsBatch(chunks);

    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(out).toHaveLength(18);
    for (let i = 0; i < 18; i++) {
      expect(out[i].index).toBe(i + 10);
      expect(out[i].embedding[0]).toBe(i + 1);
    }
  });

  it("falls back to per-item embedding only for missing or wrong-dimension items in a batch", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    generateMock
      .mockResolvedValueOnce({
        data: [
          { index: 0, embedding: vec(1) },
          { index: 1, embedding: [0.1, 0.2] }, // wrong dimension
          // index 2 missing
        ],
      })
      .mockResolvedValueOnce({ data: [{ index: 0, embedding: vec(2) }] })
      .mockResolvedValueOnce({ data: [{ index: 0, embedding: vec(3) }] });

    const out = await generateEmbeddingsBatch([
      { content: "a", index: 0 },
      { content: "b", index: 1 },
      { content: "c", index: 2 },
    ]);

    expect(generateMock).toHaveBeenCalledTimes(3);
    expect(generateMock.mock.calls[1][0].requestBody.input).toBe("b");
    expect(generateMock.mock.calls[2][0].requestBody.input).toBe("c");
    expect(out.map((r) => [r.index, r.embedding[0]])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
  });

  it("falls back to per-item calls when a batch request fails and omits permanently failing items", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    generateMock
      .mockRejectedValueOnce(new Error("batch rejected"))
      .mockResolvedValueOnce({ data: [{ index: 0, embedding: vec(1) }] })
      .mockRejectedValueOnce(new Error("poison chunk"))
      .mockResolvedValueOnce({ data: [{ index: 0, embedding: vec(3) }] });

    const out = await generateEmbeddingsBatch([
      { content: "a", index: 5 },
      { content: "bad", index: 6 },
      { content: "c", index: 7 },
    ]);

    expect(generateMock).toHaveBeenCalledTimes(4);
    expect(out.map((r) => [r.index, r.embedding[0]])).toEqual([
      [5, 1],
      [7, 3],
    ]);
  });

  it("rejects non-finite embedding values in single generateEmbedding", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    const bad = vec(1);
    bad[10] = Number.NaN;
    generateMock.mockResolvedValueOnce({ data: [{ index: 0, embedding: bad }] });

    await expect(generateEmbedding("hello")).rejects.toThrow(/non-finite/i);
  });

  it("does not retry a failing single-chunk batch twice", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    generateMock.mockRejectedValueOnce(new Error("upstream 500"));

    const out = await generateEmbeddingsBatch([{ content: "only", index: 0 }]);

    expect(out).toEqual([]);
    expect(generateMock).toHaveBeenCalledTimes(1);
  });

  it("aborts per-item fallback and subsequent batches on fatal 401 provider error", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    const authErr = Object.assign(new Error("unauthorized"), { statusCode: 401 });
    generateMock.mockRejectedValueOnce(authErr);

    const chunks = Array.from({ length: 20 }, (_, i) => ({
      content: `chunk-${i}`,
      index: i,
    }));

    const out = await generateEmbeddingsBatch(chunks);

    expect(out).toEqual([]);
    expect(generateMock).toHaveBeenCalledTimes(1);
  });

  it("stops remaining per-item fallback calls and batches if fallback hits 402", async () => {
    process.env.OPENROUTER_API_KEY = "sk-test-key";
    const paymentErr = Object.assign(new Error("insufficient credits"), {
      statusCode: 402,
    });
    generateMock
      .mockRejectedValueOnce(new Error("batch timeout"))
      .mockResolvedValueOnce({ data: [{ index: 0, embedding: vec(1) }] })
      .mockRejectedValueOnce(paymentErr);

    const chunks = Array.from({ length: 20 }, (_, i) => ({
      content: `chunk-${i}`,
      index: i,
    }));

    const out = await generateEmbeddingsBatch(chunks);

    expect(generateMock).toHaveBeenCalledTimes(3);
    expect(out).toHaveLength(1);
    expect(out[0].index).toBe(0);
  });
});
