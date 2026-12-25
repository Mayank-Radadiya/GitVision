import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  event: {} as unknown,
  exists: false,
  values: {} as Record<string, unknown>,
  grants: 0,
  failGrant: false,
  credited: false,
  verify: vi.fn(),
}));
vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        state.values = values;
        const commit = async () => {
          state.exists = true;
        };
        return { onConflictDoNothing: commit, onConflictDoUpdate: commit };
      },
    }),
  },
}));
vi.mock("@/src/lib/credits", () => ({
  grantSignupCredits: async () => {
    state.grants++;
    if (state.failGrant) throw new Error("temporary grant failure");
    if (state.credited) return null;
    state.credited = true;
    return 100;
  },
}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "svix-id": "id",
      "svix-timestamp": "1",
      "svix-signature": "signature",
    }),
}));
vi.mock("svix", () => ({
  Webhook: class {
    verify(body: string) {
      state.verify(body);
      return state.event;
    }
  },
}));
vi.mock("@/src/lib/logger", () => ({ logger: { error: vi.fn() } }));

import { POST } from "@/app/api/webhooks/clerk/route";

beforeEach(() => {
  process.env.CLERK_WEBHOOK_SECRET = "test";
  state.event = {
    type: "user.created",
    data: { id: "user_1", email_addresses: [] },
  };
  state.exists = false;
  state.grants = 0;
  state.failGrant = false;
  state.credited = false;
  vi.clearAllMocks();
});

const invoke = (body = "{}") =>
  POST(
    new Request("https://example.test/api/webhooks/clerk", {
      method: "POST",
      body,
    }),
  );

describe("signup provisioning recovery", () => {
  it("retries the signup grant after the user insert committed but granting failed", async () => {
    state.failGrant = true;
    expect((await invoke()).status).toBe(500);
    expect(state.exists).toBe(true);
    expect(state.credited).toBe(false);
    state.failGrant = false;
    expect((await invoke()).status).toBe(200);
    expect(state.grants).toBe(2);
    expect(state.credited).toBe(true);
    expect(state.values.credits).toBe(0);
  });

  it("uses the same ledger grant helper when an update is the first delivery", async () => {
    state.event = {
      type: "user.updated",
      data: { id: "user_1", email_addresses: [] },
    };
    expect((await invoke()).status).toBe(200);
    expect(state.values.credits).toBe(0);
    expect(state.grants).toBe(1);
    expect(state.credited).toBe(true);
  });

  it("passes the exact signed body bytes to Svix", async () => {
    const raw = '{ "type": "user.created", "data": {} }\n';
    await invoke(raw);
    expect(state.verify).toHaveBeenCalledWith(raw);
  });
});
