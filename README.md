<div align="center">

# GitVision

**Understand a repository. Trace an answer to the code.**

Repository intelligence, a focused code workspace, and AI answers with source citations — built as a full-stack college project.

![Next.js 15](https://img.shields.io/badge/Next.js-15-111111?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?logo=tailwindcss&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle-c5f74f?logo=drizzle&logoColor=111111)
![Clerk](https://img.shields.io/badge/Clerk-6c47ff?logo=clerk&logoColor=white)
![1,328 tests passing](https://img.shields.io/badge/tests-1%2C328%20passing-22c55e)

[Features](#key-features) · [Architecture](#architecture) · [Quick start](#quick-start--local-setup) · [Verification](#quality--verification) · [Limits & roadmap](#known-limits--roadmap)

</div>

![GitVision landing page on desktop](docs/screenshots/landing-hero.png)

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/landing-features.png" alt="GitVision repository intelligence features" width="100%" /><br /><sub>Features · 1440 × 900</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/sign-in.png" alt="GitVision sign-in page" width="100%" /><br /><sub>Sign in · 1440 × 900</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/landing-mobile.png" alt="GitVision landing page on mobile" width="234" /><br /><sub>Mobile · 390 × 844</sub></td>
    <td valign="middle">
      <strong>From repository URL to repository context.</strong><br /><br />
      Import a GitHub repository, explore its files and development activity, and ask questions grounded in its source.<br /><br />
      <sub>Public pages captured with Playwright against the running app. The landing page's sample workspace, where shown, uses demonstration fixtures.</sub>
    </td>
  </tr>
</table>

## Key features

| Capability | What you can do |
| --- | --- |
| **Repository Intelligence** | Explore repository metadata, contributor activity, commits, issues, pull requests, and on-demand AI commit summaries in one dashboard. |
| **Code Viewer + Durable Inline Ask** | Navigate syntax-highlighted files, find code quickly, and ask in context. Inline Ask creates a saved conversation that survives reloads and can continue in full chat. |
| **RAG Chat with Citations** | Stream Gemini answers backed by bounded source context or hybrid retrieval. Follow file/line citations, revisit saved conversations, and use general chat for questions outside a project. |
| **Sync & Resiliency** | Import and index asynchronously with Inngest; monitor progress, re-sync changes, and recover stalled or partial work. Central provider helpers bound retries and timeouts. |
| **Credits & Safety** | Track credit usage with idempotent signup grants and compensation on failed work. Clerk sessions, ownership checks, rate limits, signed webhooks, and redacted logs protect application boundaries. |

## Architecture

```mermaid
flowchart LR
    Browser[Browser] --> App[Next.js 15 App Router<br/>React 19 workspace]
    App --> API[tRPC / API routes<br/>ownership · credits · streaming]
    App <--> Clerk[Clerk<br/>sessions · custom auth]
    Clerk -->|signed user webhooks| API
    API <-->|Drizzle ORM| DB[(Neon PostgreSQL<br/>pgvector + pg_trgm)]
    API -->|import / sync events| Jobs[Inngest<br/>ingestion · indexing · recovery]
    Jobs <-->|repository source / activity| GitHub[GitHub API]
    Jobs -->|files · status · vectors| DB
    API -->|chat · query rewriting · summaries| Gemini[Gemini<br/>gemini-3.5-flash-lite]
    API -->|query embeddings| Embeddings[OpenRouter embeddings<br/>qwen/qwen3-embedding-8b · 768d]
    Jobs -->|code embeddings| Embeddings
    DB -->|source context · hybrid retrieval| API
```

Project chat checks index readiness before charging. Small repositories use a bounded source dump; larger contexts fall through to hybrid retrieval. Retrieval failures stop the turn and request compensation. Source citations make answers inspectable; they do not guarantee correctness.

The Neon HTTP driver uses compensating writes for multi-step work rather than interactive database transactions. Access control lives in server-side session and ownership checks; PostgreSQL RLS is not enabled. See the dated [architecture guide](docs/architecture.md), [security notes](docs/SECURITY.md), and [decision records](docs/DECISIONS.md) for deeper implementation context.

## Tech stack

| Layer | Technology |
| --- | --- |
| App & language | Next.js 15 App Router, React 19, TypeScript |
| UI | Tailwind CSS 4, Radix UI, Framer Motion, Shiki, Recharts |
| API & client state | tRPC 11, TanStack Query, streaming HTTP routes |
| Database | Neon PostgreSQL, Drizzle ORM, pgvector, pg_trgm |
| Authentication | Clerk custom forms, Google OAuth, signed user webhooks |
| AI generation | Google Gemini `gemini-3.5-flash-lite` via AI SDK |
| Embeddings | OpenRouter `qwen/qwen3-embedding-8b`, 768 dimensions |
| Repository & jobs | GitHub API / Octokit, Inngest |
| Quality & tooling | Bun, Vitest 4, Testing Library, Playwright, ESLint, TypeScript |

## Quick start & local setup

Use **Bun 1.4.0**, matching `packageManager` and CI. Node-based tooling needs Node **20.19+ or 22.12+**; Node 22.15+ is a suitable baseline.

```sh
git clone https://github.com/Mayank-Radadiya/GitVision.git
cd GitVision
bun install --frozen-lockfile
cp .env.example .env.local
```

Fill in `.env.local` using the comments in [`.env.example`](.env.example). It is gitignored. Exported variables take precedence over local files.

| Variables | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon PostgreSQL connection; required at app startup and build time |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | A matching pair from the same Clerk instance; required at startup and build time |
| `CLERK_WEBHOOK_SECRET` | Signed user synchronization and reliable signup provisioning |
| `GITHUB_TOKEN` | Repository imports using the deployment's shared server-side token |
| `GEMINI_API_KEY` | Chat, rewriting, summaries, and repository AI features |
| `OPENROUTER_API_KEY` | Source and query embeddings |
| `INNGEST_DEV=1` | Local background jobs; keep the Inngest dev server running |

Optional Sentry, PostHog, backup, and E2E settings are documented in the template. Leave `TEST_DATABASE_URL` empty unless it points to a **disposable test database**: those suites apply migrations and write/delete fixtures.

### 1. Initialize the database

Create a Neon database, set `DATABASE_URL`, then run:

```sh
bun run db:init
bun run db:migrate
```

`db:init` enables `vector` and `pg_trgm` in the existing database. `db:migrate` applies all **20 committed migrations, `0000`–`0019`**, ending with `0019_repository_metadata_and_indexing_claim`. Both steps are required for a fresh database. Reserve `db:generate` for intentional schema changes and `db:push` for disposable development databases.

### 2. Configure Clerk

1. Create a development instance and copy its `pk_test_` / `sk_test_` keys. Enable password/email-code authentication and Google redirect sign-in for the custom forms.
2. Set sign-in and sign-up URLs to `/sign-in` and `/sign-up`, with `/dashboard` as the fallback destination. Keep the Google OAuth callback at **`/sso-callback`**.
3. Register **`https://<app-host>/api/webhooks/clerk`** for `user.created`, `user.updated`, and `user.deleted`. Save the endpoint signing secret as `CLERK_WEBHOOK_SECRET`.
4. For local development, expose that route through a public HTTPS tunnel. Confirm successful webhook deliveries in Clerk and replay failures to verify user and credit provisioning.

### 3. Run the app and background jobs

Keep `INNGEST_DEV=1` in `.env.local`. Start the app:

```sh
bun run dev
```

In a second terminal, start Inngest:

```sh
bun run inngest
```

Open **[localhost:3000](http://localhost:3000)**. In the **[Inngest dev UI](http://localhost:8288)**, register `http://localhost:3000/api/inngest` if it was not discovered. Repository creation, ingestion, indexing, re-sync, cleanup, and daily credits depend on these jobs.

For deployment, set `INNGEST_DEV=0`, supply `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` from the same environment, and sync `https://<app-host>/api/inngest` in Inngest Cloud. Local development mode disables job signature checks and must stay local.

## Quality & verification

The **25 December 2026 integration gate**, on `c3d99eb`, produced the following results. These are recorded measurements, not a claim that every live provider journey has been verified.

| Check | Result |
| --- | --- |
| Frozen dependency install | Passed; committed lockfile unchanged |
| TypeScript | `bun run typecheck` passed |
| ESLint | `bun run lint` passed with **0 warnings** |
| Vitest | **1,328 tests passed in 149 files**; 33 tests in 3 files skipped |
| Coverage | **64.84% statements · 59.26% branches · 59.49% functions · 65.97% lines**; every configured threshold passed |
| Placeholder production build | Passed on Next.js 15.5.31; all 10 static-generation steps and route output completed |
| Dependency audit | **6 advisories remain: 0 critical, 1 high, 5 moderate**; the audit exits 1 |

Coverage floors are enforced in [the Vitest configuration](vitest.config.ts):

| Scope | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: |
| Global | 35% | 28% | 27% | 36% |
| `src/lib/**` | 54% | 49% | 59% | 55% |
| `app/api/**` | 41% | 37% | 31% | 41% |

The skipped suites need a disposable `TEST_DATABASE_URL`. The integration gate used Bun 1.4.3 and Node 26.15.0; the exact Bun 1.4.0 project pin still needs CI verification. Non-failing Vite/Node tooling notices remain. The six audit findings concern transitive Zod 3, OpenTelemetry HTTP, glob, and minimatch dependencies; the [dependency report](docs/audit-w1-2026-12-25.md) records the compatibility rationale. The existing esbuild advisory exception below is the only ignored ID; the remaining audit failure is unresolved.

Run the checks locally:

```sh
bun run typecheck
bun run lint
bun run test
bun run test:coverage
bun audit --ignore=GHSA-67mh-4wv8-2f99
```

Use `bun run test`; plain `bun test` invokes a different runner. **Stop Next dev before building in the same checkout** because both use `.next`. The recorded compilation-only build used:

```sh
DATABASE_URL="postgresql://user:pass@localhost:5432/db" NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_placeholder" CLERK_SECRET_KEY="sk_test_placeholder" bun run build
```

Those placeholders verify compilation, not database connectivity or authentication. The screenshots above were captured separately against the running app with real local configuration.

For browser tests, run `bun run test:e2e` with real Clerk development keys, a disposable application database, and working webhook provisioning. Setup creates/reuses a fixture user and stores its session in gitignored `e2e/.auth/user.json`; database and Clerk configuration is checked before the server starts. Authenticated import, chat, citation, and refund journeys still need live-service verification, and several accessibility/RAG specs remain `fixme`. Fixtures share an identity, so isolate instances/databases for concurrent runs. `bun run eval:retrieval` is a manual, paid provider evaluation requiring explicit authorization.

## Known limits & roadmap

| Today | Next |
| --- | --- |
| Embeddings cover at most **500 files**; ingestion skips files larger than **1 MB**. | Broader indexing coverage and clearer controls for large repositories. |
| Initial history imports at most **100 commits**; issues and PRs are capped at **2,000 each**, with **10 inline comments per item**. Check sync status before assuming freshness. | Deeper history and more complete discussion imports. |
| Repository access uses a shared deployment GitHub token. Contributor analytics do not provide shared tenancy. | Per-user GitHub authorization, team invitations, and role-based access. |
| The free credit workflow is implemented. **Pro and Team plans are coming soon**; paid checkout is unavailable. | Billing and paid plans. |
| Source code is retained until project/account deletion; account deletion is a hard cascade. Existing exports do not cover the full account. | Full account export and a recoverable deletion window. |
| Unit and mocked integration tests pass; complete authenticated provider journeys remain a separate verification step. | Expanded live-service E2E and accessibility coverage, plus remaining dependency fixes. |

## License & credits

Built by [Mayank Radadiya](https://github.com/Mayank-Radadiya) and [contributors](https://github.com/Mayank-Radadiya/GitVision/graphs/contributors), with the open-source tools credited above and their respective licenses.

No `LICENSE` file is currently included. This repository has **no explicit open-source license**.
