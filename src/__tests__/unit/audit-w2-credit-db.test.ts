// This suite runs the actual helper SQL through psql in a disposable schema.
// Only the transport is replaced; Postgres enforces locks, atomicity and keys.
// Set TEST_DATABASE_URL to a disposable PostgreSQL instance to run it.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const database = vi.hoisted(() => ({
  url: process.env.TEST_DATABASE_URL,
  schema: `audit_w2_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
}));

/** Render only the Drizzle SQL chunk types used by these helpers. */
function compile(value: unknown): string {
  if (value == null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  const chunk = value as { queryChunks?: unknown[]; value?: unknown };
  if (Array.isArray(chunk.queryChunks))
    return chunk.queryChunks.map(compile).join("");
  if (Array.isArray(chunk.value)) return chunk.value.join("");
  if ("value" in chunk) return compile(chunk.value);
  throw new Error("Unsupported SQL chunk");
}

async function query(statement: string): Promise<string> {
  const { stdout } = await promisify(execFile)(
    "psql",
    [
      database.url!,
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      "VERBOSITY=verbose",
      "-q",
      "-tAc",
      `SET search_path TO ${database.schema}; ${statement}`,
    ],
    { env: { ...process.env, PGCONNECT_TIMEOUT: "5" } },
  );
  return stdout.trim();
}

vi.mock("@/db", () => ({
  db: {
    execute: async (statement: unknown) => {
      try {
        const result = await query(compile(statement));
        if (!result) return { rows: [] };
        const [balance, retry, invalid] = result.split("|");
        return {
          rows: [
            {
              balance_after: balance === "" ? null : Number(balance),
              retry: retry === "t",
              invalid_baseline: invalid === "t",
            },
          ],
        };
      } catch (error) {
        const stderr = String((error as { stderr?: string }).stderr);
        // Match the structured fields the Neon transport exposes in production.
        if (
          stderr.includes("23505") &&
          stderr.includes('"credit_transactions_ref_id_idx"')
        ) {
          throw new Error("Drizzle query failed", {
            cause: {
              code: "23505",
              constraint: "credit_transactions_ref_id_idx",
            },
          });
        }
        throw error;
      }
    },
  },
}));
vi.mock("@/src/lib/logger", () => ({ logger: { error: vi.fn() } }));

import {
  grantCredits,
  grantSignupCredits,
  openCharge,
  refundCredits,
  spendCredits,
} from "@/src/lib/credits";

describe
  .skipIf(!database.url)
  .sequential("real Postgres credit accounting", () => {
    beforeAll(async () => {
      await query(`CREATE SCHEMA ${database.schema}; SET search_path TO ${database.schema};
      CREATE TABLE users (id text PRIMARY KEY, credits integer NOT NULL DEFAULT 0, updated_at timestamptz DEFAULT now());
      CREATE TABLE credit_transactions (id bigserial PRIMARY KEY, user_id text REFERENCES users(id), delta integer NOT NULL, reason text NOT NULL, balance_after integer NOT NULL, ref_id text);
      CREATE UNIQUE INDEX credit_transactions_ref_id_idx ON credit_transactions(ref_id);`);
    });
    beforeEach(async () => {
      await query(
        "TRUNCATE credit_transactions, users; INSERT INTO users(id, credits) VALUES ('user_1', 0)",
      );
    });
    afterAll(async () => {
      await query(`DROP SCHEMA ${database.schema} CASCADE`);
    });

    const balance = () =>
      query("SELECT credits FROM users WHERE id = 'user_1'");
    const ledger = () =>
      query("SELECT count(*) || ':' || sum(delta) FROM credit_transactions");

    it("grants once under simultaneous first deliveries and records one balanced ledger row", async () => {
      const results = await Promise.all(
        Array.from({ length: 12 }, () => grantSignupCredits("user_1")),
      );
      expect(results.filter((result) => result !== null)).toEqual([100]);
      expect(await balance()).toBe("100");
      expect(await ledger()).toBe("1:100");
      expect(await query("SELECT ref_id FROM credit_transactions")).toBe(
        "signup:user_1",
      );
    });

    it("does not refill credits when signup is replayed after spending", async () => {
      await grantSignupCredits("user_1");
      await spendCredits("user_1", 30, "project_creation");
      expect(await grantSignupCredits("user_1")).toBeNull();
      expect(await balance()).toBe("70");
      expect(await ledger()).toBe("2:70");
    });

    it("recognizes a legacy signup ledger row without a refId", async () => {
      await grantCredits("user_1", 100, "signup_grant");
      await spendCredits("user_1", 25, "project_creation");
      expect(await grantSignupCredits("user_1")).toBeNull();
      expect(await balance()).toBe("75");
      expect(await ledger()).toBe("2:75");
    });

    it("reconciles a historical unledgered welcome grant without increasing the balance", async () => {
      await query("UPDATE users SET credits = 100");
      await spendCredits("user_1", 100, "project_creation");
      expect(await grantSignupCredits("user_1")).toBe(0);
      expect(await balance()).toBe("0");
      expect(await ledger()).toBe("2:0");
      expect(await grantSignupCredits("user_1")).toBeNull();
    });

    it("reconciles a legacy balance once while concurrent spends are occurring", async () => {
      await query("UPDATE users SET credits = 100");
      await Promise.all([
        ...Array.from({ length: 4 }, () => grantSignupCredits("user_1")),
        ...Array.from({ length: 4 }, () =>
          spendCredits("user_1", 5, "chat_turn"),
        ),
      ]);
      expect(await balance()).toBe("80");
      expect(await ledger()).toBe("5:80");
      expect(
        await query(
          "SELECT count(*) FROM credit_transactions WHERE reason = 'signup_grant'",
        ),
      ).toBe("1");
    });

    it("surfaces ambiguous historical discrepancies instead of minting credits", async () => {
      await query("UPDATE users SET credits = 25");
      await expect(grantSignupCredits("user_1")).rejects.toThrow(
        "needs reconciliation",
      );
      expect(await balance()).toBe("25");
      expect(await query("SELECT count(*) FROM credit_transactions")).toBe("0");
    });

    it("rolls back the balance if ledger insertion fails, and recovers on retry", async () => {
      await query(
        "ALTER TABLE credit_transactions ADD CONSTRAINT fail_grant CHECK(reason <> 'signup_grant')",
      );
      await expect(grantSignupCredits("user_1")).rejects.toThrow();
      expect(await balance()).toBe("0");
      expect(await query("SELECT count(*) FROM credit_transactions")).toBe("0");
      await query("ALTER TABLE credit_transactions DROP CONSTRAINT fail_grant");
      expect(await grantSignupCredits("user_1")).toBe(100);
      expect(await ledger()).toBe("1:100");
    });

    it("deduplicates simultaneous refunds without a second balance update", async () => {
      await grantSignupCredits("user_1");
      await spendCredits("user_1", 10, "project_creation");
      const results = await Promise.all(
        Array.from({ length: 12 }, () =>
          refundCredits("user_1", 10, "project_creation", "job_1:refund"),
        ),
      );
      expect(results.filter((result) => result !== null)).toEqual([100]);
      expect(await balance()).toBe("100");
      expect(await ledger()).toBe("3:100");
    });

    it("allows refund recovery using the exported handle key", async () => {
      await grantSignupCredits("user_1");
      const charge = await openCharge("user_1", 10, "project_creation");
      expect(charge).not.toBeNull();
      await refundCredits(
        "user_1",
        10,
        "project_creation",
        charge!.refundRefId,
      );
      await charge!.refund();
      expect(await balance()).toBe("100");
      expect(await ledger()).toBe("3:100");
    });

    it("keeps distinct concurrent grants and spends reconciled", async () => {
      await grantSignupCredits("user_1");
      await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          i % 2
            ? spendCredits("user_1", 7, "chat_turn", `spend:${i}`)
            : grantCredits("user_1", 3, "daily_grant", `grant:${i}`),
        ),
      );
      expect(await balance()).toBe("84");
      expect(await ledger()).toBe("9:84");
      expect(
        await query(
          "SELECT balance_after FROM credit_transactions ORDER BY id DESC LIMIT 1",
        ),
      ).toBe("84");
    });
  });
