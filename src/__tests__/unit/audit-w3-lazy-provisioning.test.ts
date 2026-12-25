import { beforeEach, describe, expect, it, vi } from "vitest";
import { usersTable } from "@/db/schema";

type User = { id: string; credits: number };
let user: User | undefined;
let inserted: Record<string, unknown>[];
const { grant, createRepo } = vi.hoisted(() => ({
  grant: vi.fn(),
  createRepo: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({
    users: {
      getUser: async () => ({
        emailAddresses: [{ emailAddress: "new@test.local" }],
        firstName: "New",
        lastName: "User",
      }),
    },
  }),
}));
vi.mock("@/db", () => ({
  db: {
    select: () => {
      let table: unknown;
      const query = {
        from: (value: unknown) => {
          table = value;
          return query;
        },
        where: () => query,
        limit: async () =>
          table === usersTable
            ? user
              ? [user]
              : []
            : [],
      };
      return query;
    },
    insert: () => ({
      values: (value: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          inserted.push(value);
          user ??= { id: String(value.id), credits: Number(value.credits) };
        },
      }),
    }),
  },
}));
vi.mock("@/src/lib/credits", () => ({
  PROJECT_CREATION_COST: 10,
  COMMIT_SUMMARY_COST: 1,
  RISK_ANALYSIS_COST: 1,
  grantSignupCredits: grant,
  openCharge: async () => ({ settle: vi.fn(), refund: vi.fn() }),
}));
vi.mock("@/src/lib/github", () => ({ createNewProject: createRepo }));
vi.mock("@/src/lib/inngest/client", () => ({
  inngest: { send: async () => ({ ids: ["event"] }) },
}));
vi.mock("@/src/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { createProjectService } from "@/src/features/dashboard/server/router/services/projectService";
const create = () =>
  createProjectService().createProject(
    { projectName: "test", repoUrl: "https://github.com/acme/widget" },
    "user1",
  );

beforeEach(() => {
  user = undefined;
  inserted = [];
  createRepo.mockReset().mockResolvedValue({ projectId: "p1" });
  grant.mockReset().mockImplementation(async () => {
    user!.credits += 100;
    return user!.credits;
  });
});

describe("lazy user provisioning", () => {
  it("creates a zero-balance user and delegates the signup grant to the shared ledger helper", async () => {
    await create();
    expect(inserted[0]).toMatchObject({ id: "user1", credits: 0 });
    expect(grant).toHaveBeenCalledExactlyOnceWith("user1");
    expect(user?.credits).toBe(100);
    expect(createRepo).toHaveBeenCalledOnce();
  });

  it("recovers if insertion succeeded but the first grant failed", async () => {
    grant.mockRejectedValueOnce(new Error("temporary failure"));
    await expect(create()).rejects.toThrow();
    expect(user?.credits).toBe(0);
    expect(createRepo).not.toHaveBeenCalled();
    await create();
    expect(inserted).toHaveLength(1);
    expect(user?.credits).toBe(100);
    expect(grant).toHaveBeenCalledTimes(2);
  });

  it("defers existing-account reconciliation to the helper and re-reads the balance", async () => {
    user = { id: "user1", credits: 90 };
    grant.mockResolvedValueOnce(null);
    await create();
    expect(inserted).toHaveLength(0);
    expect(grant).toHaveBeenCalledExactlyOnceWith("user1");
    expect(user.credits).toBe(90);
  });
});
