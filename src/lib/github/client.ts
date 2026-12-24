// ============================================================================
// GitHub Module — Octokit Instance & HTTP Utilities
// ============================================================================
// Handles the actual connection to the outside world.
// Nothing else in the module should create Octokit instances.

import { Octokit } from "octokit";
import axios, { AxiosRequestConfig } from "axios";
import { GITHUB_CONFIG, RETRYABLE_STATUS_CODES } from "./constants";
import { logger } from "@/src/lib/logger";
import {
  GitHubAPIError,
  GitHubRateLimitError,
  GitHubNotFoundError,
} from "./errors";

// ── Authenticated Octokit singleton ──
// Built on first use, never at module load. `src/lib/github/index.ts` is
// imported by the project router and by `_app.ts`, so a module-load throw
// here took down every tRPC call — chat included, which never touches
// GitHub — and could break `next build`. The token is still required, it is
// just required where it is used.

let octokit: Octokit | null = null;

export function getOctokit(): Octokit {
  if (!octokit) {
    const auth = process.env.GITHUB_TOKEN;
    if (!auth) {
      throw new Error("GITHUB_TOKEN environment variable is required");
    }
    octokit = new Octokit({ auth });
  }
  return octokit;
}

export function getGitHubAuthHeader(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return {};
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

type HeaderBag =
  | Record<string, string | string[] | number | undefined>
  | { get?: (name: string) => string | null }
  | undefined;

function readHeader(headers: HeaderBag, name: string): string | null {
  if (!headers) return null;
  if (typeof headers.get === "function") {
    const val = headers.get(name) ?? headers.get(name.toLowerCase());
    return val ?? null;
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target || value == null) continue;
    if (Array.isArray(value)) return value[0] ?? null;
    return String(value);
  }
  return null;
}

export interface RateLimitDetails {
  isRateLimited: boolean;
  waitMs: number | null;
  resetAt: Date | null;
  retryAfterSeconds: number | null;
}

/**
 * Detects GitHub primary and secondary rate limits across Axios and Octokit
 * responses (both 429 and 403 with rate-limit headers or messages).
 */
export function inspectGitHubRateLimit(
  statusCode: number | undefined,
  headers: HeaderBag,
  message?: string,
  graphqlErrors?: ReadonlyArray<{ type?: string; message?: string }>,
): RateLimitDetails {
  const remaining = readHeader(headers, "x-ratelimit-remaining");
  const retryAfterRaw = readHeader(headers, "retry-after");
  const resetRaw = readHeader(headers, "x-ratelimit-reset");

  const hasRateLimitMessage =
    typeof message === "string" &&
    /(?:secondary\s+)?rate\s+limit|abuse\s+detection/i.test(message);

  const hasGraphQLRateLimitError =
    Array.isArray(graphqlErrors) &&
    graphqlErrors.some(
      (entry) =>
        entry?.type === "RATE_LIMITED" ||
        entry?.type === "RATE_LIMIT" ||
        (typeof entry?.message === "string" &&
          /(?:secondary\s+)?rate\s+limit|abuse\s+detection/i.test(entry.message)),
    );

  const isRateLimited =
    statusCode === 429 ||
    hasGraphQLRateLimitError ||
    (statusCode === 403 &&
      (remaining === "0" || retryAfterRaw !== null || hasRateLimitMessage));

  if (!isRateLimited) {
    return {
      isRateLimited: false,
      waitMs: null,
      resetAt: null,
      retryAfterSeconds: null,
    };
  }

  let retryAfterSeconds: number | null = null;
  let resetAt: Date | null = null;
  let waitMs: number | null = null;

  if (retryAfterRaw) {
    const asNumber = Number(retryAfterRaw);
    if (Number.isFinite(asNumber) && asNumber >= 0) {
      retryAfterSeconds = Math.ceil(asNumber);
      waitMs = retryAfterSeconds * 1000;
      resetAt = new Date(Date.now() + waitMs);
    } else {
      const asDate = new Date(retryAfterRaw);
      if (!Number.isNaN(asDate.getTime())) {
        resetAt = asDate;
        waitMs = Math.max(0, asDate.getTime() - Date.now());
        retryAfterSeconds = Math.ceil(waitMs / 1000);
      }
    }
  } else if (resetRaw) {
    const epochSeconds = Number(resetRaw);
    if (Number.isFinite(epochSeconds) && epochSeconds > 0) {
      resetAt = new Date(epochSeconds * 1000);
      waitMs = Math.max(0, resetAt.getTime() - Date.now());
      retryAfterSeconds = Math.ceil(waitMs / 1000);
    }
  }

  return { isRateLimited: true, waitMs, resetAt, retryAfterSeconds };
}

function buildRateLimitError(details: RateLimitDetails, fallbackMessage?: string) {
  const suffix = details.resetAt
    ? ` (resets at ${details.resetAt.toISOString()})`
    : details.retryAfterSeconds != null
      ? ` (retry after ${details.retryAfterSeconds}s)`
      : "";
  return new GitHubRateLimitError(
    `${fallbackMessage || "GitHub API rate limit exceeded"}${suffix}`,
    { resetAt: details.resetAt, retryAfterSeconds: details.retryAfterSeconds },
  );
}

function computeBackoffWaitMs(
  attempt: number,
  baseDelay: number,
  rateLimit: RateLimitDetails,
): number | null {
  if (rateLimit.isRateLimited && rateLimit.waitMs !== null) {
    // If GitHub wants us to wait longer than our cap, fail fast so the
    // caller (or Inngest) can reschedule instead of blocking a serverless slot.
    if (rateLimit.waitMs > GITHUB_CONFIG.MAX_RATE_LIMIT_WAIT_MS) {
      return null;
    }
    return Math.max(rateLimit.waitMs, baseDelay);
  }
  return Math.min(
    baseDelay * Math.pow(2, attempt),
    GITHUB_CONFIG.MAX_RETRY_DELAY,
  );
}

/**
 * Retries an arbitrary Octokit/GraphQL operation on transient 5xx and rate limits,
 * honoring `Retry-After` and `x-ratelimit-reset` when present.
 */
export async function withGitHubRetry<T>(
  operation: () => Promise<T>,
  label: string,
  retries: number = GITHUB_CONFIG.MAX_RETRIES,
  baseDelay: number = GITHUB_CONFIG.BASE_RETRY_DELAY,
): Promise<T> {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await operation();
    } catch (error: unknown) {
      const err = error as {
        status?: number;
        headers?: HeaderBag;
        response?: { status?: number; headers?: HeaderBag };
        message?: string;
        errors?: ReadonlyArray<{ type?: string; message?: string }>;
      };
      const statusCode = err?.status ?? err?.response?.status;
      const headers = err?.response?.headers ?? err?.headers;
      const rateLimit = inspectGitHubRateLimit(
        statusCode,
        headers,
        err?.message,
        err?.errors,
      );
      const isRetryable =
        rateLimit.isRateLimited ||
        (statusCode !== undefined &&
          statusCode !== 404 &&
          RETRYABLE_STATUS_CODES.includes(
            statusCode as (typeof RETRYABLE_STATUS_CODES)[number],
          ));

      if (isRetryable && attempt < retries - 1) {
        const waitTime = computeBackoffWaitMs(attempt, baseDelay, rateLimit);
        if (waitTime === null) {
          throw buildRateLimitError(rateLimit);
        }
        logger.warn(
          `[GitHub] Retry ${attempt + 1}/${retries} for ${label} after ${statusCode ?? "error"} — waiting ${waitTime}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitTime));
        continue;
      }

      if (rateLimit.isRateLimited) {
        throw buildRateLimitError(rateLimit);
      }

      throw error;
    }
  }

  throw new GitHubAPIError(`Max retries (${retries}) reached for ${label}`, 500);
}

/**
 * Streams a repository tarball straight from the GitHub API.
 * Octokit cannot hand back a response body as a stream, so this stays the one
 * sanctioned place services/ may reach GitHub over HTTP — see the
 * `no-restricted-imports` rule in eslint.config.mjs.
 */
export async function fetchRepoTarballStream(
  owner: string,
  repo: string,
  retries: number = GITHUB_CONFIG.MAX_RETRIES,
  baseDelay: number = GITHUB_CONFIG.BASE_RETRY_DELAY,
) {
  const url = `https://api.github.com/repos/${owner}/${repo}/tarball`;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await axios({
        method: "get",
        url,
        responseType: "stream",
        headers: {
          ...getGitHubAuthHeader(),
          Accept: "application/vnd.github.v3+json",
        },
        timeout: 120000, // 2-minute timeout for large repos
      });
    } catch (error: unknown) {
      const axiosError = error as {
        response?: { status?: number; headers?: HeaderBag };
        message?: string;
      };
      const statusCode = axiosError?.response?.status;
      const headers = axiosError?.response?.headers;
      const rateLimit = inspectGitHubRateLimit(
        statusCode,
        headers,
        axiosError?.message,
      );
      const isRetryable =
        rateLimit.isRateLimited ||
        (statusCode !== undefined &&
          statusCode !== 404 &&
          RETRYABLE_STATUS_CODES.includes(
            statusCode as (typeof RETRYABLE_STATUS_CODES)[number],
          ));

      if (isRetryable && attempt < retries - 1) {
        const waitTime = computeBackoffWaitMs(attempt, baseDelay, rateLimit);
        if (waitTime === null) {
          throw buildRateLimitError(rateLimit);
        }
        logger.warn(
          `[GitHub] Tarball retry ${attempt + 1}/${retries} after ${statusCode} — waiting ${waitTime}ms`,
          { owner, repo },
        );
        await new Promise((resolve) => setTimeout(resolve, waitTime));
        continue;
      }

      if (rateLimit.isRateLimited) {
        throw buildRateLimitError(rateLimit);
      }
      if (statusCode === 404) {
        throw new GitHubNotFoundError("Repository tarball", `${owner}/${repo}`);
      }
      if (statusCode && statusCode >= 400) {
        throw new GitHubAPIError(
          `GitHub tarball download failed: ${axiosError.message || "Unknown error"}`,
          statusCode,
          { owner, repo, attempt: attempt + 1 },
        );
      }

      throw error;
    }
  }

  throw new GitHubAPIError(
    `Max retries (${retries}) reached for tarball: ${owner}/${repo}`,
    500,
  );
}

/**
 * HTTP GET with automatic retries and exponential backoff.
 * Retries on 404 (GitHub CDN propagation lag), 429, rate-limited 403, and 5xx.
 */
export async function fetchWithRetry(
  url: string,
  options: AxiosRequestConfig = {},
  retries: number = GITHUB_CONFIG.MAX_RETRIES,
  delay: number = GITHUB_CONFIG.BASE_RETRY_DELAY,
) {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await axios.get(url, {
        ...options,
        timeout: options.timeout || GITHUB_CONFIG.REQUEST_TIMEOUT,
      });
    } catch (error: unknown) {
      lastError = error as Error;
      const axiosError = error as {
        response?: { status?: number; headers?: HeaderBag };
        message?: string;
      };
      const statusCode = axiosError.response?.status;
      const headers = axiosError.response?.headers;
      const rateLimit = inspectGitHubRateLimit(
        statusCode,
        headers,
        axiosError.message,
      );

      const isRetryable =
        rateLimit.isRateLimited ||
        (statusCode &&
          RETRYABLE_STATUS_CODES.includes(
            statusCode as (typeof RETRYABLE_STATUS_CODES)[number],
          ));

      if (isRetryable && attempt < retries - 1) {
        const waitTime = computeBackoffWaitMs(attempt, delay, rateLimit);
        if (waitTime === null) {
          throw buildRateLimitError(rateLimit);
        }
        logger.warn(
          `[GitHub] Retry ${attempt + 1}/${retries} after ${statusCode} — waiting ${waitTime}ms`,
          { url },
        );
        await new Promise((resolve) => setTimeout(resolve, waitTime));
        continue;
      }

      if (rateLimit.isRateLimited) throw buildRateLimitError(rateLimit);
      if (statusCode === 404) throw new GitHubNotFoundError("Resource", url);
      if (statusCode && statusCode >= 400) {
        throw new GitHubAPIError(
          `GitHub API failed: ${axiosError.message || "Unknown error"}`,
          statusCode,
          { url, attempt: attempt + 1 },
        );
      }

      throw error;
    }
  }

  throw new GitHubAPIError(
    `Max retries (${retries}) reached for URL: ${url}`,
    500,
    { lastError: lastError?.message },
  );
}
