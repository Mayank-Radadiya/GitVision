import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: null }),
}));
vi.mock("@/src/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/src/lib/trpc/routers/_app", async () => {
  const { createTRPCRouter, publicProcedure } =
    await import("@/src/lib/trpc/init");
  const { TRPCError } = await import("@trpc/server");
  return {
    appRouter: createTRPCRouter({
      secret: publicProcedure.query(() => {
        throw new Error("SQL password=private-provider-secret");
      }),
      bad: publicProcedure.query(() => {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose a valid project",
        });
      }),
    }),
  };
});

import { GET } from "@/app/api/trpc/[trpc]/route";
import { POST } from "@/app/api/csp-report/route";
import { logger } from "@/src/lib/logger";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("production tRPC wire errors", () => {
  it("masks the actual serialized top-level error, data message, and stack", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await GET(
      new Request("https://example.test/api/trpc/secret"),
    );
    const wire = await response.text();
    expect(response.status).toBe(500);
    expect(wire).not.toContain("private-provider-secret");
    const payload = JSON.parse(wire);
    expect(payload.error.json.message).toBe("An error occurred");
    expect(payload.error.json.data.message).toBe("An error occurred");
    expect(payload.error.json.data.stack).toBeUndefined();
  });

  it("preserves useful public validation errors", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await GET(
      new Request("https://example.test/api/trpc/bad"),
    );
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Choose a valid project");
  });
});

function report(body: unknown) {
  return POST(
    new Request("https://example.test/api/csp-report", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

describe("bounded typed CSP reports", () => {
  it.each([
    null,
    1,
    "bad",
    { "csp-report": 1 },
    {
      "csp-report": {
        "document-uri": {},
        "blocked-uri": [],
        "violated-directive": 5,
        "source-file": null,
      },
    },
    [
      {
        type: "csp-violation",
        body: {
          documentURL: 4,
          blockedURL: false,
          effectiveDirective: {},
          sourceFile: [],
          lineNumber: "12",
        },
      },
    ],
    [{ type: "csp-violation", body: "bad" }],
  ])(
    "never calls string methods on untrusted field types: %j",
    async (body) => {
      expect((await report(body)).status).toBe(204);
    },
  );

  it("retains valid typed fields and truncates logged strings", async () => {
    await report([
      {
        type: "csp-violation",
        body: {
          effectiveDirective: "script-src",
          blockedURL: "x".repeat(1000),
          documentURL: "https://example.test",
          sourceFile: "app.js",
          lineNumber: 12,
        },
      },
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("script-src"),
      expect.objectContaining({ blockedUri: "x".repeat(512), lineNumber: 12 }),
    );
  });

  it("cancels a stream before consuming its unbounded remainder", async () => {
    let chunksRead = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          chunksRead++;
          controller.enqueue(new Uint8Array(8192));
        },
        cancel,
      },
      { highWaterMark: 0 },
    );
    const request = { body, headers: new Headers() } as Request;
    expect((await POST(request)).status).toBe(204);
    expect(chunksRead).toBe(3);
    expect(cancel).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("oversized"),
    );
  });

  it("counts UTF-8 bytes rather than JavaScript characters", async () => {
    const raw = JSON.stringify({
      "csp-report": { "blocked-uri": "🙂".repeat(5000) },
    });
    expect(raw.length).toBeLessThan(16384);
    expect(
      (
        await POST(
          new Request("https://example.test", { method: "POST", body: raw }),
        )
      ).status,
    ).toBe(204);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("oversized"),
    );
    expect(logger.warn).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
    );
  });

  it("rejects a declared oversized stream without reading it", async () => {
    const pull = vi.fn();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>(
      { pull, cancel },
      { highWaterMark: 0 },
    );
    await POST({
      body,
      headers: new Headers({ "content-length": "999999" }),
    } as Request);
    expect(pull).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });
});
