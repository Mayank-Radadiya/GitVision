# GitVision

GitVision imports GitHub repositories, displays repository analytics and source
files, and answers questions using repository context. It uses Next.js 15,
React 19, TypeScript, Tailwind 4, Drizzle, Clerk, and Inngest.

## Product scope

- Repository dashboard, syntax-highlighted file browser, issues and pull
  requests, contributor analytics, and on-demand commit summaries.
- General and project chat with streaming responses, persistent full-chat
  history, and source citations. The code viewer's inline Ask is temporary.
- Gemini `gemini-3.5-flash-lite` for chat, query rewriting/classification, and
  summaries; OpenRouter `qwen/qwen3-embedding-8b` for 768-dimensional embeddings.
- Neon PostgreSQL with `vector` and `pg_trgm`; source code is stored in
  `project_files` until project/account deletion.
- Custom Clerk password, email verification, password reset, and Google redirect
  forms. User synchronization uses signed Clerk webhooks.

Embedding coverage is capped at 500 files, ingestion skips files larger than
1 MB, initial history imports at most 100 commits, and issues/PRs are capped at
2,000 each with ten inline comments per item. Check the Inngest sync job before
assuming a complete or continuously refreshed Git history mirror.

The landing product preview uses fixtures. Paid plans, checkout, shared team
tenancy/invitations, per-user GitHub repository authorization, full account
export, and a soft-delete window are not implemented.

## Local setup

Use Bun **1.4.0** (the `packageManager` pin and CI version) and a supported Node
runtime for Node-based tooling. The Vite 8 toolchain requires Node 20.19+ or
22.12+; Node 22.15+ is a suitable baseline. Install the committed dependency set:

```sh
bun install --frozen-lockfile
cp .env.example .env.local
```

Fill in the empty values in [.env.example](.env.example). Exported environment
variables take precedence. Bun loads local environment files for scripts;
Next.js loads `.env.local` for the app. Never commit credentials.

| Variables | Required for |
| --- | --- |
| `DATABASE_URL` | App startup and build; use Neon PostgreSQL with `vector` and `pg_trgm` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | App startup and build; both must belong to the same Clerk instance |
| `CLERK_WEBHOOK_SECRET` | Reliable user synchronization and signup provisioning |
| `GITHUB_TOKEN` | Imports using the deployment's shared server token |
| `GEMINI_API_KEY` | Chat, query rewrite, summaries, and repository AI features |
| `OPENROUTER_API_KEY` | Code and query embeddings |
| `INNGEST_DEV=1` plus a running dev server | Local background jobs |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `INNGEST_DEV=0` | Production Inngest events and signed job requests |

`TEST_DATABASE_URL` is optional and must stay **empty** unless it points at a
disposable database. Sentry, PostHog, backup location, and E2E fixture overrides
are optional; their names and defaults are documented in the template.

### Clerk configuration

1. Create a Clerk development instance and copy its `pk_test_` and `sk_test_`
   keys. Enable the password/email-code and Google authentication methods used
   by the custom forms. The Google callback route is `/sso-callback`.
2. Set sign-in/sign-up URLs to `/sign-in` and `/sign-up`, with `/dashboard`
   as the fallback destination. The environment names are in the template.
3. Add `https://<app-host>/api/webhooks/clerk` in Clerk's Webhooks dashboard and
   subscribe to `user.created`, `user.updated`, and `user.deleted`. Copy that
   endpoint's signing secret into `CLERK_WEBHOOK_SECRET`.
4. Locally, expose the webhook route through a public HTTPS tunnel. Verify a
   successful delivery in Clerk's dashboard and replay failed events. Browser
   authentication alone does not prove that the local user and credit ledger
   were provisioned.

### Database and background jobs

For a fresh database, enable extensions and apply the committed migrations:

```sh
bun run db:init
bun run db:migrate
```

`db:init` enables `vector` and `pg_trgm` in an existing database; it does not
create a database or apply migrations. `db:generate` generates a migration for
an intentional schema change. `db:push` reconciles schema directly and is for
disposable local development, not a substitute for shared migrations.

Start Next and Inngest in separate terminals:

```sh
bun run dev
```

```sh
bun run inngest
```

With `INNGEST_DEV=1`, open the Inngest dev UI at
<http://localhost:8288> and register <http://localhost:3000/api/inngest> if it
was not discovered. Adjust the app port if needed. Creation, indexing, re-sync,
cleanup, and daily credit jobs need this service running.

In production, set `INNGEST_DEV=0`, configure both cloud keys from the same
Inngest environment, and sync `https://<app-host>/api/inngest` in Inngest Cloud.
Confirm the endpoint is reachable and jobs execute. Development mode disables
request signature checks and must not be deployed.

## Verification

```sh
bun audit --ignore=GHSA-67mh-4wv8-2f99
bun run typecheck
bun run lint
bun run test
bun run test:coverage
bun run build
```

Use `bun run test`, since plain `bun test` invokes Bun's separate test runner.
Do not run Next dev and build concurrently in one checkout: they share `.next`.
A compilation-only build can use placeholders:

```sh
DATABASE_URL="postgresql://user:pass@localhost:5432/db" NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_placeholder" CLERK_SECRET_KEY="sk_test_placeholder" bun run build
```

Placeholders do not provide a working browser demo or verify real services.
The 25 December 2026 W1 run passed **1,200 tests in 131 files**, with 23 tests
in two real-database suites skipped because `TEST_DATABASE_URL` was unset.
Coverage was 62.08% statements, 57.12% branches, 56.77% functions, and 63.10%
lines; all configured thresholds passed. These are dated measurements.
Verification details and dependency exceptions are recorded in
[the tooling report](docs/audit-w1-2026-12-25.md).

### Browser tests

```sh
bun run test:e2e
```

Playwright checks `DATABASE_URL` and both Clerk keys while loading its config,
before starting the web server. Missing configuration fails immediately with
variable names and setup instructions. Authenticated tests require real
development-instance keys (`pk_test_` / `sk_test_`), a disposable application
database, and successful Clerk webhook provisioning. Setup creates/reuses a
fixture user and saves its session in gitignored `e2e/.auth/user.json`.
`CLERK_TESTING_PUBLISHABLE_KEY`, when set, must match the app publishable key;
empty optional overrides use the documented defaults.

`CLERK_E2E_USER_EMAIL` and `CLERK_E2E_USER_PASSWORD` override the shared fixture
identity. Current specs share that identity; use distinct instances/databases
for concurrent runs. Repository ingestion additionally needs GitHub, Inngest,
and AI provider configuration. Several axe routes and the grounded RAG spec
remain marked `fixme`. Public hero checks use
`bunx playwright test --config playwright.hero.config.ts` after a build and
still need the app's startup environment.

`bun run eval:retrieval` performs a **manual, paid provider evaluation**. It is
not part of routine verification or CI; run it only with explicit authorization
and the intended isolated dataset/project.

## Architecture and access control

```text
app/                 App Router pages and HTTP handlers
db/                  Drizzle schema and committed SQL migrations
src/features/        auth, chat, dashboard, landing, projects, rag, user
src/lib/             GitHub, Inngest, LLM settings, credits, guards, tRPC
src/shared/          Shared UI, providers, hooks, and pure helpers
scripts/             Database operations and manual retrieval evaluation
e2e/                 Playwright support and browser specs
```

The tRPC surface has **40 procedures: 39 protected and one public** (project
26, chat 8, user 4, credits 2). The public procedure serves aggregate landing
statistics. The authenticated layout protects pages; HTTP routes and protected
procedures also validate sessions. `assertProjectOwnership` is the shared
project guard and returns the same 404 for missing and foreign projects. Chat
queries additionally constrain `userId`. PostgreSQL RLS is not enabled.

Project chat rejects a non-searchable index with `project_not_ready` (409)
before charging. A small repository uses a bounded source dump; a truncated
dump falls through to hybrid retrieval. Larger repositories use rewritten
queries and ranked code context. Source paths accompany streamed responses.
Retrieval exceptions fail the turn and trigger compensation instead of
silently producing an ungrounded project answer. General chat intentionally
uses no repository retrieval.

Read [architecture](docs/architecture.md), [security](docs/SECURITY.md), and
[architectural decisions](docs/DECISIONS.md) before changing ownership, credit,
CSP, or ingestion behavior. The `neon-http` driver uses compensating writes for
multi-step work; it does not provide interactive `db.transaction()` support.

## Other commands

| Command | Purpose |
| --- | --- |
| `bun run test:watch` | Watch the Vitest suite |
| `bun run start` | Serve a completed production build |
| `bun run db:studio` | Open Drizzle Studio |
| `bun run db:backup` | Write a verified SQL dump outside the repository |
| `bun run clean` | Delete local build artifacts, dependencies, and caches |

## License

No LICENSE file is present; this repository has no explicit open-source license.
