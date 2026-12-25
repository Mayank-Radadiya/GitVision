import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ protect: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware:
    (handler: (auth: unknown, request: unknown) => unknown) =>
    (request: unknown) =>
      handler({ protect: state.protect }, request),
}));

import proxy from "@/proxy";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("protected page auth handoff", () => {
  it("hands the original project query to sign-in as a relative return path", async () => {
    const path = "/create-project?url=https%3A%2F%2Fgithub.com%2Fa%2Fb";
    await proxy(new NextRequest(`https://example.test${path}`), {} as never);
    const options = state.protect.mock.calls[0][0];
    const signIn = new URL(options.unauthenticatedUrl);
    expect(signIn.origin).toBe("https://example.test");
    expect(signIn.pathname).toBe("/sign-in");
    expect(signIn.searchParams.get("redirect_url")).toBe(path);
  });

  it("never turns an encoded authority into an external redirect", async () => {
    await proxy(
      new NextRequest("https://example.test/%2f%2fevil.test"),
      {} as never,
    );
    const signIn = new URL(state.protect.mock.calls[0][0].unauthenticatedUrl);
    expect(signIn.origin).toBe("https://example.test");
    expect(signIn.searchParams.get("redirect_url")).toBe("/dashboard");
  });

  it("retains the API protection behavior without a browser redirect override", async () => {
    await proxy(new NextRequest("https://example.test/api/chat"), {} as never);
    expect(state.protect).toHaveBeenCalledWith();
  });
});
