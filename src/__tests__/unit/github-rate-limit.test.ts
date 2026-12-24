import { beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";

const { axiosMock } = vi.hoisted(() => ({ axiosMock: vi.fn() }));
vi.mock("axios", () => ({
  default: axiosMock,
}));

vi.mock("@/src/lib/logger", () => ({
  logger: {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    debug: () => undefined,
  },
}));

import {
  fetchRepoTarballStream,
  inspectGitHubRateLimit,
  withGitHubRetry,
} from "@/src/lib/github/client";
import { GitHubRateLimitError } from "@/src/lib/github/errors";

beforeEach(() => {
  axiosMock.mockReset();
});

describe("inspectGitHubRateLimit", () => {
  it("detects 429 with Retry-After seconds", () => {
    const res = inspectGitHubRateLimit(429, { "retry-after": "5" });
    expect(res.isRateLimited).toBe(true);
    expect(res.retryAfterSeconds).toBe(5);
    expect(res.waitMs).toBe(5000);
    expect(res.resetAt).toBeInstanceOf(Date);
  });

  it("detects 403 with x-ratelimit-remaining: 0 and x-ratelimit-reset", () => {
    const futureEpoch = Math.floor(Date.now() / 1000) + 120;
    const res = inspectGitHubRateLimit(403, {
      "x-ratelimit-remaining": "0",
      "x-ratelimit-reset": String(futureEpoch),
    });
    expect(res.isRateLimited).toBe(true);
    expect(res.resetAt).toBeInstanceOf(Date);
    expect(res.retryAfterSeconds).toBeGreaterThan(100);
  });

  it("does NOT treat an ordinary 403 permission error as a rate limit", () => {
    const res = inspectGitHubRateLimit(
      403,
      { "x-ratelimit-remaining": "4999" },
      "Resource not accessible by integration",
    );
    expect(res.isRateLimited).toBe(false);
  });

  it("detects HTTP 200 GraphQL RATE_LIMITED errors", () => {
    const res = inspectGitHubRateLimit(undefined, undefined, "GraphQL error", [
      { type: "RATE_LIMITED", message: "API rate limit already exceeded" },
    ]);
    expect(res.isRateLimited).toBe(true);
  });
});

describe("withGitHubRetry", () => {
  it("retries transient 502 errors and returns the eventual result", async () => {
    let calls = 0;
    const result = await withGitHubRetry(
      async () => {
        calls++;
        if (calls === 1) {
          throw { status: 502, message: "Bad Gateway" };
        }
        return "ok";
      },
      "test-op",
      3,
      1,
    );
    expect(result).toBe("ok");
    expect(calls).toBe(2);
  });

  it("fails fast with GitHubRateLimitError when reset exceeds MAX_RATE_LIMIT_WAIT_MS", async () => {
    const farFuture = Math.floor(Date.now() / 1000) + 3600;
    await expect(
      withGitHubRetry(
        async () => {
          throw {
            status: 403,
            response: {
              status: 403,
              headers: {
                "x-ratelimit-remaining": "0",
                "x-ratelimit-reset": String(farFuture),
              },
            },
          };
        },
        "test-rate-limit",
        3,
        1,
      ),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);
  });
});

describe("fetchRepoTarballStream", () => {
  it("retries on rate-limited 403 and succeeds on the next attempt", async () => {
    axiosMock
      .mockRejectedValueOnce({
        response: {
          status: 403,
          headers: { "x-ratelimit-remaining": "0", "retry-after": "0" },
        },
        message: "API rate limit exceeded",
      })
      .mockResolvedValueOnce({ data: Readable.from(["ok"]) });

    const res = await fetchRepoTarballStream("acme", "widget", 2, 1);
    expect(res.data).toBeDefined();
    expect(axiosMock).toHaveBeenCalledTimes(2);
  });

  it("throws GitHubRateLimitError when retries are exhausted on 429", async () => {
    axiosMock.mockRejectedValue({
      response: { status: 429, headers: { "retry-after": "0" } },
      message: "Too many requests",
    });

    await expect(
      fetchRepoTarballStream("acme", "widget", 2, 1),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);
    expect(axiosMock).toHaveBeenCalledTimes(2);
  });
});
