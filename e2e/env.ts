import { config as loadEnv } from "dotenv";

type Environment = Record<string, string | undefined>;

/** Runs while Playwright loads its config, before webServer starts. */
export function assertE2EEnvironment(
  env: Environment,
  { authenticated = true }: { authenticated?: boolean } = {},
): void {
  const problems: string[] = [];
  const required = [
    "DATABASE_URL",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "CLERK_SECRET_KEY",
  ];

  for (const name of required) {
    if (!env[name]?.trim()) problems.push(`${name} is missing`);
  }

  if (env.DATABASE_URL?.trim()) {
    try {
      const url = new URL(env.DATABASE_URL);
      if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
        throw new Error("Invalid database URL");
      }
    } catch {
      problems.push("DATABASE_URL must be a complete PostgreSQL connection URL");
    }
  }

  if (authenticated) {
    for (const [name, prefix] of [
      ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_"],
      ["CLERK_SECRET_KEY", "sk_test_"],
      ["CLERK_TESTING_PUBLISHABLE_KEY", "pk_test_"],
    ] as const) {
      const value = env[name]?.trim();
      if (value && (!value.startsWith(prefix) || value.length === prefix.length)) {
        problems.push(`${name} must be a development-instance ${prefix} key`);
      }
    }
    if (
      env.CLERK_TESTING_PUBLISHABLE_KEY?.trim() &&
      env.CLERK_TESTING_PUBLISHABLE_KEY !== env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
    ) {
      problems.push(
        "CLERK_TESTING_PUBLISHABLE_KEY must match NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY; the browser and setup must use the same instance",
      );
    }
  }

  if (problems.length) {
    throw new Error(
      [
        "Playwright environment check failed before starting the web server:",
        ...problems.map((problem) => `  - ${problem}`),
        "Copy .env.example to .env.local and configure DATABASE_URL and both Clerk keys.",
        authenticated
          ? "Use a disposable database and a Clerk development instance (pk_test_ / sk_test_). Production authentication is refused."
          : "The public preview still imports the database client and Clerk provider.",
        "See README.md for Clerk webhook setup and authenticated E2E prerequisites.",
      ].join("\n"),
    );
  }
}

export function loadE2EEnvironment(options?: { authenticated?: boolean }): void {
  // Match Next/Clerk's local precedence; exported variables always win.
  loadEnv({ path: [".env.local", ".env"], quiet: true });
  assertE2EEnvironment(process.env, options);
}
