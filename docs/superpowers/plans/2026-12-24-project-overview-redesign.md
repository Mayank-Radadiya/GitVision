# Project Overview Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the project Overview to lead with a repository snapshot band, demote AI to a compact working-column card, and keep repository status sticky beside it without breaking existing behavior.

**Architecture:** Add one presentational `RepositorySnapshot` component rendered above the existing 8/4 layout. Move `AiIntelligenceStrip` inside the main column, tighten its padding/prompt grid, and make `ReadinessPanel` sticky on tall desktop viewports via `overview.css`. Update the loading skeleton to match.

**Tech Stack:** Next.js 15 App Router, React, Tailwind v4 utility classes, plain CSS in `overview.css`, lucide-react, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-24-project-overview-redesign-design.md`

## Global Constraints

- Preserve all existing test-visible strings and accessible names: `Ask this repository`, `1 credit / turn · 90 left`, `0 credits remaining`, `0 credits left`, `No recent activity`, `No synced commits yet`, `1 / 1 file indexed`, `500 / 1,201 files indexed`, `500 considered`, `GitHub rate limit exceeded`, and absence of the accessible label `Project metrics`.
- Null/undefined metrics render `—`; never `NaN`, `undefined`, or an invented zero.
- Snapshot file value is `<indexed> / <total>` labelled `Indexed files`; never render the phrase `files indexed`.
- Snapshot never renders raw `lastSyncError` text.
- `overview.css` contains no gradients, `backdrop-filter`, or `backdrop-blur`; use existing `--card`, `--border`, `--gv-radius-lg`, `--gv-radius-md` tokens.
- Tests live only in `src/__tests__/unit/`.

## Review Focus

1. **Null or loading repository metrics** — unavailable counts should show `—` and loading should show skeletons, not zeros or `NaN`. Covered by Task 1 tests.
2. **Sync failure error duplication** — `GitHub rate limit exceeded` must appear exactly once (ReadinessPanel), not in the snapshot. Covered by Task 1 test and Task 2 integration test.
3. **Exact-text test collisions** — snapshot must not duplicate `1 / 1 file indexed`, `0 credits remaining`, `100%`, `No recent activity`, or `Project metrics`. Covered by Task 1 and Task 2 tests.
4. **Mobile/narrow layout and sticky behavior** — snapshot grid 2→3→6 columns, prompts 1→2 columns, sticky side panel only at `min-width: 1024px` and `min-height: 760px`. Covered by Task 2 CSS contract test and build.
5. **Reduced-motion/design-token safety** — no gradients or backdrop effects, existing reduced-motion rules still cover new transitions (no new animations added). Covered by Task 2 CSS contract test and existing `project-status-badge.test.tsx`.

---

### Task 1: Repository snapshot band

**Files:**
- Create: `src/features/projects/components/project-view/overview/repository-snapshot.tsx`
- Modify: `src/features/projects/components/project-view/overview/overview.css`
- Test: `src/__tests__/unit/repository-snapshot.test.tsx`

**Interfaces:**
- Consumes: `formatCount` from `@/shared/lib/format`, `describeSyncFreshness` from `./repo-vitals`, `useNow` from `./use-now`, `cn` from `@/shared/lib/utils`, `Skeleton` from `@/shared/components/ui/skeleton`.
- Produces:
  ```ts
  export interface RepositorySnapshotProps {
    star?: number | null;
    forks?: number | null;
    totalCommits?: number | null;
    totalContributors?: number | null;
    totalBranches?: number | null;
    indexedFileCount?: number | null;
    totalFileCount?: number | null;
    totalFiles?: number | null;
    syncStatus?: string | null;
    lastSyncedAt?: Date | string | null;
    createdAt?: Date | string | null;
    lastSyncError?: string | null;
    isLoading?: boolean;
    onOpenDetails?: () => void;
  }
  export function RepositorySnapshot(props: RepositorySnapshotProps): React.ReactElement;
  export default RepositorySnapshot; // memoized
  ```

- [ ] **Step 1: Write the failing component tests**

Create `src/__tests__/unit/repository-snapshot.test.tsx` using a fixed clock mock:
```ts
vi.mock("@/features/projects/components/project-view/overview/use-now", () => ({
  useNow: () => new Date("2026-12-24T12:00:00.000Z"),
}));
```
Tests:
1. Renders `role="region"` named `Repository snapshot` with values `4,175`, `8,166`, `1,280`, `2`, `3`, `1 / 1` under labels `Stars`, `Forks`, `Commits`, `Contributors`, `Branches`, `Indexed files`; asserts `queryByText("1 / 1 file indexed")` is null; footer shows `Never synced` when `lastSyncedAt` null.
2. Renders six `—` values when all numeric props are null and never renders `NaN` or `undefined`.
3. With `isLoading`, renders skeleton placeholders and no metric values or `—`.
4. With `onOpenDetails`, clicking button `View details` calls it once. Without `onOpenDetails`, no button is rendered.
5. With `lastSyncError="GitHub rate limit exceeded"` and `lastSyncedAt={null}`, raw error text is not rendered inside the snapshot.

- [ ] **Step 2: Run test to verify it fails**

Run: `bunx vitest run src/__tests__/unit/repository-snapshot.test.tsx`
Expected: FAIL — module `overview/repository-snapshot` not found.

- [ ] **Step 3: Implement `repository-snapshot.tsx` and CSS**

Component requirements:
- `<section aria-labelledby="repository-snapshot-heading" className="project-overview-snapshot min-w-0">`.
- Header: `<h2 id="repository-snapshot-heading">Repository snapshot</h2>`; optional button `type="button"` with visible text `View details` calling `onOpenDetails`.
- Body is a `<dl className="project-overview-snapshot-grid">` with six cells. Each cell is a `<div className="project-overview-snapshot-cell">` containing a `<dt>` label and `<dd className="...[font-variant-numeric:tabular-nums]">` value. Use lucide `Star`, `GitFork`, `GitCommitHorizontal`, `Users`, `GitBranch`, `FileCode2` icons with `aria-hidden="true"`.
- Values: stars/forks/commits/contributors/branches use `formatCount` when non-null else `—`. Files use `indexed = indexedFileCount ?? null`, `total = totalFileCount ?? totalFiles ?? null`; render `${formatCount(indexed)} / ${formatCount(total)}` only when both are non-null, otherwise `—`.
- Footer: if `now` is available, call `describeSyncFreshness(lastSyncedAt, now, { syncStatus, createdAt, lastSyncError })` and show its `label` with its `className`; otherwise show `lastSyncedAt ? "Sync time unavailable" : "Never synced"`. Never show `lastSyncError` itself.
- Loading: keep section/header, render six skeleton cells with `aria-hidden="true"`.

CSS additions in `overview.css`:
- `.project-overview-snapshot` uses `border: 1px solid var(--border)`, `border-radius: var(--gv-radius-lg)`, `background: var(--card)`, `overflow: hidden`.
- Header/footer padding and flex wrapping; footer `border-top: 1px solid var(--border)`.
- `.project-overview-snapshot-grid` is a grid with `gap: 1px`, `background: var(--border)`, base `grid-template-columns: repeat(2, minmax(0, 1fr))`; cells use `background: var(--card)` and comfortable padding.
- At `min-width: 640px`: 3 columns. At `min-width: 1280px`: 6 columns.
- No gradients or backdrop rules.

- [ ] **Step 4: Run tests to verify pass**

Run: `bunx vitest run src/__tests__/unit/repository-snapshot.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/features/projects/components/project-view/overview/repository-snapshot.tsx src/features/projects/components/project-view/overview/overview.css src/__tests__/unit/repository-snapshot.test.tsx
git commit -m "feat(overview): add repository snapshot band"
```

---

### Task 2: Overview composition, compact AI card and sticky status

**Files:**
- Modify: `src/features/projects/components/project-view/overview/index.tsx`
- Modify: `src/features/projects/components/project-view/overview/ai-intelligence-strip.tsx`
- Modify: `src/features/projects/components/project-view/overview/overview.css`
- Modify: `src/features/projects/components/project-view/overview/overview-skeleton.tsx`
- Test: `src/__tests__/unit/overview-layout.test.tsx`

**Interfaces:**
- Consumes: `RepositorySnapshot` and `RepositorySnapshotProps` from `./repository-snapshot`; existing `OverviewDashboardProps`, `AiIntelligenceStrip`, `ReadinessPanel`.
- Produces: no new exports; named `OverviewDashboard` keeps its props unchanged.

- [ ] **Step 1: Write the failing layout tests**

Create `src/__tests__/unit/overview-layout.test.tsx`. Render named `OverviewDashboard` directly (no tRPC provider needed) with the minimal fixture pattern from `project-page-phase5.test.tsx`: `insights={{ days: 30, series: [], priorSeries: [], totals: { commitsInWindow: 0, priorWindowCommits: 0, activeDays: 0 }, work: { openIssues: 0, openPullRequests: 0 }, contributors: [], fileLanguages: [] }}`, `window={30}`, `languages={[]}`, `briefing={null}`, plus `star={4175}`, `forks={8166}`, `totalCommits={1280}`, `totalContributors={2}`, `totalBranches={3}`, `indexedFileCount={1}`, `totalFileCount={1}`, `lastSyncError="GitHub rate limit exceeded"`. Mock `next/dynamic` only if required by the existing page test setup.

Tests:
1. Snapshot region named `Repository snapshot` appears before heading `Ask this repository` in DOM order (`compareDocumentPosition` includes `DOCUMENT_POSITION_FOLLOWING`) and shows `4,175` and `1 / 1`.
2. `screen.getAllByText("GitHub rate limit exceeded")` has length 1.
3. `screen.queryByLabelText("Project metrics")` is null.
4. Existing core strings remain unique: `getByText("1 / 1 file indexed")` once; in a separate render with `creditsRemaining={0}`, `getByText("0 credits left")` and `getByText("0 credits remaining")` each once.
5. `screen.getByRole("heading", { name: "Commit activity" })` remains rendered.

- [ ] **Step 2: Run test to verify it fails**

Run: `bunx vitest run src/__tests__/unit/overview-layout.test.tsx`
Expected: FAIL — snapshot region not found; no snapshot before Ask heading.

- [ ] **Step 3: Implement composition and styling changes**

`overview/index.tsx`:
- Import and render `<RepositorySnapshot ... />` after the `insightsError` alert and before `.project-overview-layout`, forwarding all matching props (`star`, `forks`, `totalCommits`, `totalContributors`, `totalBranches`, `indexedFileCount`, `totalFileCount`, `totalFiles`, `syncStatus`, `lastSyncedAt`, `createdAt`, `lastSyncError`, `isLoading={isInsightsLoading}`, `onOpenDetails`).
- Move `<AiIntelligenceStrip ... />` from above the layout to the first child inside `.project-overview-main-col`, before `RepoBriefingSection`.
- Tighten main column spacing from `space-y-6` to `space-y-5`; change section divider classes `border-t pt-6` to `border-t pt-5` for risks, activity, and secondary sections.

`ai-intelligence-strip.tsx`:
- Keep both loading and normal `<section>` elements using `project-overview-hero`, change padding to `p-3.5 sm:p-4`, and change its visible heading to `text-base font-semibold tracking-tight` without changing heading text or controls.
- Do not rename any label, placeholder, button, prompt or data attribute.

`overview.css`:
- `.project-overview-hero`: keep existing border/radius/background.
- `.project-overview-prompts`: grid 1 column, gap `6px`; button `min-height: 32px`.
- At `min-width: 640px`: prompts become 2 columns; remove the `min-width: 1024px` 4-column rule.
- Inside the existing `@media (min-width: 1024px)` layout block, add `.project-overview-layout > .project-overview-side { position: sticky; top: 16px; align-self: start; }` only within `@media (min-width: 1024px) and (min-height: 760px)`.

`overview-skeleton.tsx`:
- Add a full-width `project-overview-snapshot` skeleton band before `.project-overview-layout` (header line + six metric blocks; use existing `Skeleton`).
- Move the `project-overview-hero` skeleton into the main column as its first child.
- Keep skeleton count/roles accessible (`role="status"`, `aria-label="Loading project overview"`).

- [ ] **Step 4: Add CSS contract test and run targeted tests**

In `overview-layout.test.tsx`, add a test reading `overview.css` with `readFileSync` that asserts:
- `.project-overview-snapshot-grid` exists;
- `position: sticky` and `min-height: 760px` exist;
- `/linear-gradient|radial-gradient|backdrop-filter|backdrop-blur/` does not match.

Run: `bunx vitest run src/__tests__/unit/overview-layout.test.tsx src/__tests__/unit/repository-snapshot.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the full verification suite**

Run:
```bash
bun run typecheck
bun run lint
bun run test
```
Expected: typecheck clean; lint 0 errors (existing warnings allowed); all tests pass including the listed existing overview tests. If `test` reveals a duplicated text node, fix the snapshot copy rather than weakening existing tests.

- [ ] **Step 6: Commit**

```bash
git add src/features/projects/components/project-view/overview/index.tsx src/features/projects/components/project-view/overview/ai-intelligence-strip.tsx src/features/projects/components/project-view/overview/overview.css src/features/projects/components/project-view/overview/overview-skeleton.tsx src/__tests__/unit/overview-layout.test.tsx
git commit -m "feat(overview): lead with repository snapshot"
```
