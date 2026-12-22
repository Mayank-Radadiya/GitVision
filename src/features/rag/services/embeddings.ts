/**
 * Embedding generation service using OpenRouter SDK
 * Generates vector embeddings for code chunks and queries
 * Model: qwen/qwen3-embedding-8b (768 dimensions for DB compatibility)
 */

import { OpenRouter } from "@openrouter/sdk";
import { logger } from "@/src/lib/logger";

let cachedApiKey: string | null = null;
let openrouterClient: OpenRouter | null = null;

export function getOpenRouterClient(): OpenRouter {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY environment variable is required");
  }
  if (!openrouterClient || cachedApiKey !== apiKey) {
    openrouterClient = new OpenRouter({ apiKey });
    cachedApiKey = apiKey;
  }
  return openrouterClient;
}

const FATAL_PROVIDER_STATUS_CODES = new Set([401, 402, 403, 404]);

function isFatalProviderError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { statusCode?: unknown; status?: unknown };
  const status =
    typeof record.statusCode === "number"
      ? record.statusCode
      : typeof record.status === "number"
        ? record.status
        : undefined;
  return status !== undefined && FATAL_PROVIDER_STATUS_CODES.has(status);
}

const EMBEDDING_MODEL = "qwen/qwen3-embedding-8b";
const EMBEDDING_DIMENSIONS = 768;
const EMBEDDING_BATCH_SIZE = 16;

// A hung provider connection would otherwise park the caller until Inngest's
// step timeout expires, burning the whole budget on one request. Fail fast so
// the retry policy below gets a chance to run.
const REQUEST_TIMEOUT_MS = 30_000;

// The SDK only retries when a policy is passed explicitly (its default branch
// is "no retry"), so an unsupplied policy meant a single transient 429 or
// connection blip permanently failed one chunk with no backoff. The SDK's own
// default backoff allows up to an hour of elapsed retrying, which is far too
// long inside a batched ingestion loop — cap it well under the step timeout.
const REQUEST_RETRIES = {
  strategy: "backoff" as const,
  retryConnectionErrors: true,
  backoff: {
    initialInterval: 500,
    maxInterval: 10_000,
    exponent: 1.5,
    maxElapsedTime: 20_000,
  },
};

// Rate limiting configuration (OpenRouter has higher limits than Gemini free tier)
const RATE_LIMIT = {
  minDelayMs: 200, // 200ms between requests
};

let lastRequestTime = 0;

// Serializes rate-limit enforcement. A plain read-then-sleep-then-write raced:
// concurrent callers (e.g. the 5-in-parallel batches in generateEmbeddingsBatch)
// all read the same lastRequestTime, slept the same amount, then fired together.
// Chaining on a promise makes the check-and-update atomic.
let rateLimitQueue: Promise<void> = Promise.resolve();

/**
 * Sleep for a specified duration
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Apply rate limiting before making API calls.
 * Callers await the previous caller's delay before measuring — so concurrent
 * calls are spaced RATE_LIMIT.minDelayMs apart instead of bursting.
 */
function applyRateLimit(): Promise<void> {
  const run = rateLimitQueue.then(async () => {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;

    if (timeSinceLastRequest < RATE_LIMIT.minDelayMs) {
      await sleep(RATE_LIMIT.minDelayMs - timeSinceLastRequest);
    }

    lastRequestTime = Date.now();
  });
  // Keep the chain alive even if one link rejects.
  rateLimitQueue = run.catch(() => {});
  return run;
}

function validateEmbeddingVector(embeddingData: unknown): number[] {
  if (!Array.isArray(embeddingData)) {
    throw new Error("Expected float array embedding, got string (base64)");
  }

  if (embeddingData.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Expected ${EMBEDDING_DIMENSIONS} dimensions, got ${embeddingData.length}`,
    );
  }

  for (let i = 0; i < embeddingData.length; i++) {
    const value = embeddingData[i];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`Invalid non-finite embedding value at index ${i}`);
    }
  }

  return embeddingData;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  await applyRateLimit();

  const client = getOpenRouterClient();
  const result = await client.embeddings.generate(
    {
      requestBody: {
        model: EMBEDDING_MODEL,
        input: text,
        encodingFormat: "float",
        dimensions: EMBEDDING_DIMENSIONS,
      },
    },
    { timeoutMs: REQUEST_TIMEOUT_MS, retries: REQUEST_RETRIES },
  );

  if (typeof result === "string") {
    throw new Error(`Unexpected string response from OpenRouter: ${result}`);
  }

  const first = result.data?.[0];
  if (!first) {
    throw new Error("OpenRouter returned empty embedding data");
  }

  return validateEmbeddingVector(first.embedding);
}

export const generateQueryEmbedding = generateEmbedding;

/**
 * Generate embeddings for multiple chunks using batched OpenRouter requests
 * (`input: string[]`), preserving original chunk index mapping, validating
 * dimensions, and falling back to per-item calls for any failed batch or
 * missing/invalid item.
 */
export async function generateEmbeddingsBatch(
  chunks: Array<{ content: string; index: number }>,
): Promise<Array<{ embedding: number[]; index: number }>> {
  if (chunks.length === 0) return [];

  const results: Array<{ embedding: number[]; index: number }> = [];
  const errors: Array<{ index: number; error: Error }> = [];

  let fatalBatchAbort = false;

  for (let i = 0; i < chunks.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = chunks.slice(i, i + EMBEDDING_BATCH_SIZE);
    if (fatalBatchAbort) break;

    let client: OpenRouter;
    try {
      client = getOpenRouterClient();
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      for (const remaining of chunks.slice(i)) {
        errors.push({ index: remaining.index, error: err });
      }
      break;
    }

    const mapped = new Map<number, number[]>();
    const missingPositions: number[] = [];

    try {
      await applyRateLimit();
      const result = await client.embeddings.generate(
        {
          requestBody: {
            model: EMBEDDING_MODEL,
            input: batch.map((c) => c.content),
            encodingFormat: "float",
            dimensions: EMBEDDING_DIMENSIONS,
          },
        },
        { timeoutMs: REQUEST_TIMEOUT_MS, retries: REQUEST_RETRIES },
      );

      if (typeof result === "string") {
        throw new Error(`Unexpected string response from OpenRouter: ${result}`);
      }

      if (!Array.isArray(result.data)) {
        throw new Error("OpenRouter batch response missing data array");
      }

      const canUsePositionalFallback = result.data.length === batch.length;
      const itemErrors = new Map<number, Error>();

      for (let pos = 0; pos < result.data.length; pos++) {
        const item = result.data[pos];
        const rawSlot =
          typeof item?.index === "number"
            ? item.index
            : canUsePositionalFallback
              ? pos
              : -1;

        if (!Number.isInteger(rawSlot) || rawSlot < 0 || rawSlot >= batch.length) {
          throw new Error(
            `OpenRouter returned invalid embedding index ${String(item?.index)} for batch of ${batch.length}`,
          );
        }

        if (mapped.has(rawSlot) || itemErrors.has(rawSlot)) {
          throw new Error(
            `OpenRouter returned duplicate embedding index ${rawSlot}`,
          );
        }

        try {
          mapped.set(rawSlot, validateEmbeddingVector(item.embedding));
        } catch (error) {
          itemErrors.set(
            rawSlot,
            error instanceof Error ? error : new Error(String(error)),
          );
        }
      }

      for (let pos = 0; pos < batch.length; pos++) {
        if (!mapped.has(pos)) {
          if (batch.length === 1 && itemErrors.has(pos)) {
            errors.push({
              index: batch[pos].index,
              error: itemErrors.get(pos)!,
            });
          } else {
            missingPositions.push(pos);
          }
        }
      }
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      if (isFatalProviderError(error)) {
        for (const remaining of chunks.slice(i)) {
          errors.push({ index: remaining.index, error: err });
        }
        fatalBatchAbort = true;
        break;
      }
      if (batch.length === 1) {
        errors.push({ index: batch[0].index, error: err });
      } else {
        logger.warn(
          `Batch embedding request failed for ${batch.length} chunks; falling back to per-item requests: ${err.message}`,
        );
        for (let pos = 0; pos < batch.length; pos++) {
          missingPositions.push(pos);
        }
      }
    }

    for (let m = 0; m < missingPositions.length; m++) {
      const pos = missingPositions[m];
      const chunk = batch[pos];
      try {
        const embedding = await generateEmbedding(chunk.content);
        mapped.set(pos, embedding);
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        errors.push({ index: chunk.index, error: err });
        if (isFatalProviderError(error)) {
          for (const skippedPos of missingPositions.slice(m + 1)) {
            errors.push({ index: batch[skippedPos].index, error: err });
          }
          for (const remaining of chunks.slice(i + batch.length)) {
            errors.push({ index: remaining.index, error: err });
          }
          fatalBatchAbort = true;
          break;
        }
      }
    }

    for (let pos = 0; pos < batch.length; pos++) {
      const embedding = mapped.get(pos);
      if (embedding) {
        results.push({ embedding, index: batch[pos].index });
      }
    }
  }

  // Log errors if any
  if (errors.length > 0) {
    logger.warn(
      `Failed to generate ${errors.length} embeddings out of ${chunks.length}`,
    );
    for (const err of errors) {
      logger.warn(`  - Chunk ${err.index}: ${err.error.message}`);
    }
  }

  return results;
}

/**
 * Preprocess code content before embedding
 * Adds context to help the model understand the code better
 */
export function preprocessCodeForEmbedding(
  code: string,
  filePath: string,
  chunkType: string,
): string {
  const language = filePath.split(".").pop()?.toLowerCase() || "unknown";

  // Add file context as a comment
  const context = `// File: ${filePath}
// Language: ${language}
// Type: ${chunkType}

`;

  return context + code;
}
