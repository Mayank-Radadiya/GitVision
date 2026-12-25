import { describe, expect, it } from "vitest";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { assertE2EEnvironment } from "../../../e2e/env";

const configured = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/gitvision_test",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_fixture",
  CLERK_SECRET_KEY: "sk_test_fixture",
};

describe("Playwright environment preflight", () => {
  it("reports every missing prerequisite before server startup", () => {
    expect(() => assertE2EEnvironment({})).toThrow(
      /DATABASE_URL is missing[\s\S]*NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is missing[\s\S]*CLERK_SECRET_KEY is missing[\s\S]*\.env.local/,
    );
  });

  it("accepts the configured development environment and an empty testing override", () => {
    expect(() =>
      assertE2EEnvironment({ ...configured, CLERK_TESTING_PUBLISHABLE_KEY: "" }),
    ).not.toThrow();
  });

  it.each(["postgresql://", "https://example.com/db", "   "])(
    "rejects an unusable database URL: %s",
    (DATABASE_URL) => {
      expect(() =>
        assertE2EEnvironment({ ...configured, DATABASE_URL }),
      ).toThrow(/DATABASE_URL/);
    },
  );

  it.each(["sk_live_private-value", "sk_test_"])(
    "refuses production keys and unfilled templates without echoing credentials",
    (CLERK_SECRET_KEY) => {
      let message = "";
      try {
        assertE2EEnvironment({ ...configured, CLERK_SECRET_KEY });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain("CLERK_SECRET_KEY must be a development-instance");
      expect(message).not.toContain("private-value");
    },
  );

  it("rejects a testing override that authenticates against another instance", () => {
    expect(() =>
      assertE2EEnvironment({
        ...configured,
        CLERK_TESTING_PUBLISHABLE_KEY: "pk_test_other",
      }),
    ).toThrow(/must match NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/);
  });

  it("allows public preview checks without minting test sessions", () => {
    expect(() =>
      assertE2EEnvironment(
        { ...configured, CLERK_SECRET_KEY: "sk_live_fixture" },
        { authenticated: false },
      ),
    ).not.toThrow();
  });

  it("keeps a filled Clerk secret intact when the template is parsed", () => {
    const template = readFileSync(".env.example", "utf8");
    const filled = template.replace(/^CLERK_SECRET_KEY=.*$/m, "CLERK_SECRET_KEY=sk_test_filled");
    expect(parse(filled).CLERK_SECRET_KEY).toBe("sk_test_filled");
    expect(parse(template).TEST_DATABASE_URL).toBe("");
  });
});
