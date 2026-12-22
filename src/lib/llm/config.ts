/**
 * Pinned Gemini Flash model id. Deliberately not a floating `-latest` alias:
 * an alias can be repointed without a deploy or changelog entry.
 *
 * Upgraded from `gemini-2.0-flash-001` (which now returns HTTP 404 from the
 * Gemini API) to `gemini-3.5-flash-lite` (verified live for generateText,
 * streamText, and generateObject).
 */
export const PINNED_GEMINI_FLASH = "gemini-3.5-flash-lite";

/**
 * Central tuning point for all Gemini model calls.
 *
 * Every value here bounds cost, latency, or hang-time for a model invocation.
 * Keep the numbers in one place so tuning is a single edit.
 */

export const LLM_SETTINGS = {
  /**
   * Main chat answer (streamed). Generous total for long code answers; the
   * streaming fields abort a stalled stream rather than a slow-but-moving one.
   */
  chat: {
    model: PINNED_GEMINI_FLASH,
    maxRetries: 2,
    maxOutputTokens: 4096,
    timeout: { totalMs: 120_000, firstChunkMs: 30_000, chunkMs: 15_000 },
  },
  /**
   * Best-effort standalone-query rewrite. Falls back to the raw message on
   * failure, so retrying is not worth the added latency.
   */
  queryRewrite: {
    model: PINNED_GEMINI_FLASH,
    maxRetries: 1,
    maxOutputTokens: 64,
    timeout: { totalMs: 12_000, stepMs: 12_000 },
  },
  /**
   * Commit-diff summary. Called from a background GitHub service (no request
   * abort signal available).
   */
  commitSummary: {
    model: PINNED_GEMINI_FLASH,
    maxRetries: 2,
    maxOutputTokens: 1500,
    timeout: { totalMs: 30_000, stepMs: 30_000 },
  },
} as const;
