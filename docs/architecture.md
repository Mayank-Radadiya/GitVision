# Architecture

This describes the implementation at the 25 December 2026 audit baseline
(`81af210`). Historical plans under `docs/superpowers/` describe their recorded
dates; current source and shared configuration take precedence.

## Layers and boundaries

```text
app/                 Next.js App Router pages and HTTP handlers
db/                  Drizzle schema and SQL migrations
src/features/        auth, chat, dashboard, landing, projects, rag, user
src/lib/             tRPC, GitHub, Inngest, LLM, credits, rate limits, guards
src/shared/          UI, providers, hooks, pure helpers
```

The intended direction is `app → features → lib → db`. Composition roots cross
this direction: tRPC registers feature routers; Inngest invokes the RAG
ingestion pipeline; GitHub file ingestion reuses the chunker's content hash.
These are conventions to review, not mechanically enforced import boundaries.

The GitHub module's public entry is `src/lib/github/index.ts`. It owns the
deployment-wide token, Octokit/axios clients, retries, limits, and error types.
There is no per-user GitHub authorization or GitHub App installation flow.

## Authentication and API surface

Authentication uses custom forms under `src/features/auth`, backed by Clerk
hooks: password sign-in/up, email-code verification, password reset, and Google
OAuth through the full-page `/sso-callback` route. Signed webhooks at
`/api/webhooks/clerk` synchronize users.

The main layout gates protected pages, and each HTTP route checks its own
session. Four tRPC routers expose 40 procedures:

| Router | Procedures | Protection |
| --- | ---: | --- |
| Project | 26 | 25 protected; `getPublicStats` public aggregate statistics |
| Chat | 8 | Protected |
| User | 4 | Protected |
| Credits | 2 | Protected |

Streaming chat is an HTTP route rather than a tRPC procedure. Other handlers
cover embeddings and SSE progress, project overview sections, health, Inngest,
Clerk webhooks, and CSP reports.

## Ingestion

```mermaid
flowchart TD
    A[Authenticated repository submission] --> B[Validate URL and create project]
    B --> C[Charge credits and send project/created]
    C --> D[Inngest imports GitHub tarball and discussions]
    D --> E[Persist project_files and metadata]
    E --> F[Send embeddings/generate]
    F --> G[Claim indexing work and chunk files]
    G --> H[OpenRouter embeddings]
    H --> I[Persist code_embeddings in pgvector]
    I --> J[Finalize completed or partial status]
```

Creation uses explicit compensation if charging or enqueueing fails. Ingestion
is asynchronous and can leave partially imported data after a terminal error;
re-sync/retry is the recovery path. Tarball ingestion drops symlinks and paths
containing `..`, handles stream failures, and skips files over 1 MB. Embedding
coverage is capped at 500 files, prioritizing short files. Initial commit
history imports at most 100 commits; issues and PRs are capped at 2,000 each,
with ten inline comments per item. These are bounded imports, not complete
mirrors. Check `src/lib/github/constants.ts` and the Inngest sync job before
making freshness or completeness claims.

The database retains source in `project_files.code` until project/account
deletion. `code_embeddings` stores 768-dimensional
`qwen/qwen3-embedding-8b` vectors from OpenRouter with an HNSW cosine index.
`pg_trgm` supports text search. Inngest serves six jobs for creation, embedding,
re-sync, stale re-sync, cleanup, and daily credit grants. Local development
requires the Inngest dev server; production requires event/signing keys and a
synced deployed endpoint. See the [setup guide](../README.md).

## Grounded chat

```mermaid
flowchart TD
    A[POST /api/chat] --> B[Authenticate, validate, rate limit]
    B --> C[Check project and chat ownership]
    C --> D{Project index searchable?}
    D -->|No| E[409 project_not_ready before charging]
    D -->|Yes or general chat| F[openCharge and load history]
    F --> G{Chat mode}
    G -->|General| H[General prompt without repository retrieval]
    G -->|Project| I{Small source dump fits context budget?}
    I -->|Yes| J[Bounded source dump and ranked file paths]
    I -->|No| K[Rewrite query, hybrid retrieval, rank context]
    J --> L[Build grounded prompt]
    K --> L
    H --> M[Stream Gemini response]
    L --> M
    M --> N[Persist full-chat messages and source paths]
    K -.->|Retrieval exception| O[Fail stream and request refund]
    J -.->|Source read exception| O
    M -.->|Error or abort| O
```

`src/lib/llm/config.ts` pins `gemini-3.5-flash-lite` for chat, query rewrite,
classification, summaries, and related AI features. Central LLM helpers own
timeouts/retries and output bounds. A small-project dump that exceeds the
request's context budget falls through to hybrid retrieval rather than silently
omitting larger source files. Retrieval exceptions fail the project turn.
Empty or partial context requires the model to state its evidence limits;
grounding constrains the prompt but does not guarantee answer correctness.

The response's source paths come from retrieved context. The client renders
file/line links, and full-chat mode stores messages and sources for reloads.
At the audit baseline, code-viewer inline Ask omits a durable `chatId` and is a
temporary session. Authenticated provider and citation click-through journeys
need separate browser verification.

## Ownership and state guarantees

`assertProjectOwnership(projectId, userId)` in `src/lib/guards.ts` is the shared
project ownership primitive, including dashboard service calls. It filters by
project ID and owner in the same query and returns the row. A miss throws
`ProjectAccessError`, which extends `TRPCError` with `NOT_FOUND`. Foreign and
missing projects receive the same 404. The former service-local
`verifyOwnership` helper has been removed. Chat ownership uses `userId`
predicates and route checks; it is not a second project ownership primitive.

There is no PostgreSQL row-level security. New user-data queries must carry the
appropriate owner filter or call the guard. Layout authentication alone does
not establish resource ownership.

The driver is `drizzle-orm/neon-http`. It is stateless HTTP and does not support
interactive `db.transaction()` callbacks. Multi-step creation and model work
therefore use compensating writes through the central credit helpers.
`openCharge` owns in-process settle/refund state and a keyed ledger refund.
At this baseline, its refund key is held by the process and simultaneous keyed
replay remains a documented limitation; this is not durable crash recovery or
an exactly-once distributed transaction. See [security](SECURITY.md) and D-11 in
[the decision records](DECISIONS.md).

## Deliberate limits

- Account deletion is a hard cascade, without a grace period or automatic
  source-retention sweep. Chat export and repository snapshot downloads do not
  provide full self-service account export.
- Contributor analytics do not implement shared tenancy, team invitations,
  or role-based repository access. Paid tiers and checkout are unavailable.
- Inngest owns background jobs; there is no separate queue service. Dashboard
  aggregation and request-scoped reuse are not a general persistent cache.
- Unit and mocked integration coverage does not certify live Clerk, GitHub,
  database, or AI behavior. Dated verification counts and environment needs are
  in the [README](../README.md) and [W1 report](audit-w1-2026-12-25.md).
