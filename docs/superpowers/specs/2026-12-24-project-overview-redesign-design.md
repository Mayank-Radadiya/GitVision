# Project Overview Redesign — Design

## Intent

The project Overview currently opens with a full-width Ask-AI form while the repository's most concrete facts (stars, forks, commits, contributors, branches, searchable files) sit as 10–11px text in a narrow side column. For a newly synced or short-history repository, several large empty-state boxes fill the page, so the first screen says little about the repository itself.

This change makes the Overview a repository command center: repository facts first, AI assistance as a compact secondary tool, and health status alongside the working column. All existing data, actions, navigation and empty-state honesty stay intact.

## Goals

- Lead with a single, visual **Repository snapshot** band showing six repository facts at a glance: Stars, Forks, Commits, Contributors, Branches and Indexed files.
- Keep a clear visual hierarchy: snapshot figures are the largest numbers on the page; section headings remain readable; side facts stay secondary.
- Demote the AI composer: keep every existing AI control and message, but place it at the top of the main working column in a tighter card with a 2-column prompt grid instead of a full-width 4-across wall.
- Make **Repository status** sticky on tall desktop viewports so health, sync and open-work facts remain visible while reading the main column. It scrolls normally on mobile and short viewports.
- Tighten vertical rhythm between main sections and update the loading skeleton to mirror the new first paint.

## Non-goals

- No data model, tRPC, credit, indexing or risk-analysis behavior changes.
- No new routes, navigation items or header controls.
- No removal of empty, failed, partial-index, zero-credit or outdated-report states.
- No redesign of the project header or section rail.

## Anti-goals

- A grid of six identical floating SaaS cards. The snapshot is one framed ledger band with hairline dividers and oversized tabular figures.
- Gradients, glass, backdrop blur or decorative animation. Surfaces stay flat using existing `.project-workspace` tokens and radii.
- Repeating exact status strings from the side panel in the snapshot; tests rely on unique text nodes and the side panel owns detailed sync/index copy.

## Constraints

- Preserve all existing accessible names, role contracts and test strings: `Ask this repository`, `1 credit / turn · 90 left`, `0 credits remaining`, `0 credits left`, `No recent activity`, `No synced commits yet`, `1 / 1 file indexed`, `500 / 1,201 files indexed`, `500 considered`, `GitHub rate limit exceeded`, `Project metrics` must remain absent, and every region/button tested by `project-overview-redesign.test.tsx`, `project-page-phase5.test.tsx`, `project-dashboard-interactions.test.tsx`, `project-status-badge.test.tsx`.
- `overview.css` must not introduce gradients or backdrop filters; colors/radii/motion come from unified tokens.
- Null or unavailable figures render `—`, never `NaN`, `undefined` or a misleading zero.
- Snapshot displays file coverage as `indexed / total` with the label `Indexed files` — never the exact phrase `files indexed`.
- Snapshot footer may show a resolved sync freshness label, but never raw `lastSyncError` text (the side panel owns it).

## Approaches considered

1. **Reorder only** — move existing cards around without a new component. Cheap, but repository facts stay tiny and the page still reads as a stack of empty boxes. Rejected.
2. **Six independent stat cards + card-heavy sections** — familiar dashboard look, but generic card-kit visual language and extra borders/padding make the page taller. Rejected.
3. **Single snapshot ledger band + compact AI card + sticky status rail** — one distinctive focal element, low chrome, minimal structural change, preserves existing components and contracts. Chosen.

## Agreed design

Order inside the Overview content root:

1. Optional insights error banner (unchanged).
2. **Repository snapshot** — full-width framed band. Header row: `Repository snapshot` heading and optional `View details` button wired to `onOpenDetails`. Body: six-cell ledger grid (2 columns mobile, 3 at `sm`, 6 at wide desktop) using lucide icons, sentence-case labels, large `tabular-nums` values from `formatCount`. Footer: sync freshness status from `describeSyncFreshness`/`useNow` (`Not synced yet` when absent). Loading state renders skeleton cells.
3. Existing 8/4 layout:
   - Main column: compact `AiIntelligenceStrip` first, then brief, risks, activity, recent commits, contributors/languages, with slightly tighter spacing (`space-y-5`, dividers `pt-5`).
   - Side column: existing `ReadinessPanel`, sticky at `top: 16px` only on desktop viewports at least 760px tall.

`AiIntelligenceStrip` keeps its markup, labels, validation and actions; only padding tightens and CSS prompt grid becomes 1 column on mobile, 2 columns from `sm` (no 4-column rule).

`RepositorySnapshot` is a new memoized presentational component in the overview folder. It takes existing Overview props directly (no Connected query) and has no internal data fetching.

## Left to the builder

- Exact utility classes inside the new component and skeleton.
- Small spacing/typography class adjustments in the listed files as long as test strings and accessible names do not change.
- New unit tests for the snapshot component and Overview integration; no changes to existing test expectations.
