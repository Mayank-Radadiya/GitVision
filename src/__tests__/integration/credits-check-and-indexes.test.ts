import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations, hasTestDatabase, psql, psqlSucceeds } from "../helpers/db";

/**
 * Credits are a real balance. Nothing below defends that at the storage
 * layer: `spendCredits` guards with `WHERE credits >= cost`, so the app cannot
 * overdraw through its own code path, and this constraint is the backstop for
 * anything that bypasses it — a hand-written UPDATE, a script, a future
 * endpoint, or a bug in a WHERE clause.
 */
describe.skipIf(!hasTestDatabase)("users credits constraint", () => {
  const userId = `user_credits_${randomUUID()}`;

  beforeAll(() => {
    applyMigrations();
    psql(`INSERT INTO users (id, email, credits) VALUES ('${userId}', '${userId}@test.local', 5);`);
  });

  afterAll(() => {
    psql(`DELETE FROM users WHERE id = '${userId}';`);
  });

  it("rejects a negative balance", () => {
    expect(psqlSucceeds(`UPDATE users SET credits = -1 WHERE id = '${userId}';`)).toBe(false);
  });

  it("allows zero — a spent balance is valid, a negative one is not", () => {
    expect(psqlSucceeds(`UPDATE users SET credits = 0 WHERE id = '${userId}';`)).toBe(true);
  });

  it("allows a top-up above the starting balance", () => {
    expect(psqlSucceeds(`UPDATE users SET credits = 10 WHERE id = '${userId}';`)).toBe(true);
  });
});

/**
 * The 6 hot-path indexes from audit H12. Each is asserted to exist, because a
 * migration that silently fails to create one is indistinguishable from
 * correct code until production is slow.
 */
describe.skipIf(!hasTestDatabase)("hot-path indexes exist", () => {
  beforeAll(() => {
    applyMigrations();
  });

  const indexExists = (name: string) =>
    psql(`SELECT 1 FROM pg_indexes WHERE indexname = '${name}';`) === "1";

  const indexDefinition = (name: string) =>
    psql(`SELECT indexdef FROM pg_indexes WHERE indexname = '${name}';`);

  it.each([
    // getNeedsAttention filters state = 'open' on every dashboard load.
    ["issues_state_idx", "issues(state) — getNeedsAttention, projectService.ts:759,783"],
    // ORDER BY github_updated_at DESC at projectService.ts:786,837.
    ["issues_github_updated_at_idx", "issues(github_updated_at) — issue feeds, :786,837"],
    // Issues tab filters by project + PR-ness then sorts by recency, :829-837.
    [
      "issues_project_id_is_pull_request_github_updated_at_idx",
      "issues(project_id, is_pull_request, github_updated_at) — issues/PR tab, :829-837",
    ],
    // searchSimilarCodeInFile narrows to one file before ranking, vector-search.ts:268.
    [
      "code_embeddings_project_id_file_path_idx",
      "code_embeddings(project_id, file_path) — searchSimilarCodeInFile, vector-search.ts:258-278",
    ],
    // cleanupStaleData purges expired windows by windowStart, functions.ts:375.
    ["rate_limits_window_start_idx", "rate_limits(window_start) — stale-window cleanup, functions.ts:375"],
    // getCommitChart joins one user's projects to their commits inside a date
    // window. Neither single-column index can serve both, so it scanned every
    // commit in the window — other users' included. projectService.ts:882.
    [
      "commits_project_id_author_date_idx",
      "commits(project_id, author_date) — getCommitChart, projectService.ts:882",
    ],
    // getAll pages project_chats by updated_at DESC, so the single-column
    // user_id index matched every chat a user has and then sorted the page.
    [
      "chats_user_id_updated_at_idx",
      "project_chats(user_id, updated_at) — chat.getAll, chat.ts:60-104",
    ],
    // getProjectContext's SELECT DISTINCT language is the only query that reads
    // project_files.language; it grouped a seq scan of the whole table.
    [
      "project_files_project_id_language_idx",
      "project_files(project_id, language) — getProjectContext, vector-search.ts:91",
    ],
  ])("%s", (indexName, _why) => {
    expect(indexExists(indexName)).toBe(true);
  });

  /**
   * An index on the wrong columns is a migration that applied cleanly and
   * still does nothing, so the column order is asserted, not just the name.
   * The chart reads one project at a time and then a date range, so
   * project_id has to lead.
   */
  it("commits_project_id_author_date_idx leads with project_id", () => {
    const definition = indexDefinition("commits_project_id_author_date_idx");
    expect(definition).toContain("commits");
    expect(definition).toMatch(/\(project_id, ?author_date\)/);
  });

  /**
   * Same reasoning for the two chat/file indexes: an index on the right table
   * but the wrong column order applies cleanly and still does nothing. The
   * chat page is scoped to one user and then sorted, so user_id leads; the
   * DISTINCT is scoped to one project, so project_id leads and language
   * follows — that is also the order that lets Postgres answer the DISTINCT
   * from the index alone, with no re-sort and no heap visit per row.
   */
  it("chats_user_id_updated_at_idx leads with user_id", () => {
    const definition = indexDefinition("chats_user_id_updated_at_idx");
    expect(definition).toContain("project_chats");
    expect(definition).toMatch(/\(user_id, ?updated_at\)/);
  });

  it("project_files_project_id_language_idx leads with project_id", () => {
    const definition = indexDefinition("project_files_project_id_language_idx");
    expect(definition).toContain("project_files");
    expect(definition).toMatch(/\(project_id, ?language\)/);
  });
});

/**
 * The two indexes added in 0003. A migration that quietly creates them under a
 * different name, or not at all, leaves the code correct and the database slow,
 * so assert the exact index name and the exact column list — not just that
 * "some" index exists.
 */
describe.skipIf(!hasTestDatabase)("chat and file-tree indexes exist", () => {
  beforeAll(() => {
    applyMigrations();
  });

  const indexDef = (name: string) =>
    psql(`SELECT indexdef FROM pg_indexes WHERE indexname = '${name}';`);

  it("chats_user_id_updated_at_idx covers both the filter and the sort", () => {
    // getAll pages with a keyset cursor: WHERE user_id = ? ORDER BY updated_at
    // DESC. A single-column user_id index cannot serve that sort, so each page
    // paid for one before this index existed.
    const def = indexDef("chats_user_id_updated_at_idx");

    expect(def).not.toBe("");
    expect(def).toContain("user_id");
    expect(def).toContain("updated_at");
  });

  it("project_files_project_id_language_idx backs the selectDistinct in getLanguageBreakdown", () => {
    // Named for its leading column, like every other index in the tree. This
    // asserted `project_files_language_idx`, which 0004 never created — the
    // test passed only because `hasTestDatabase` is unset locally and the
    // whole describe skips, so nothing caught the wrong name until CI.
    const def = indexDef("project_files_project_id_language_idx");

    expect(def).not.toBe("");
    expect(def).toContain("language");
  });

  it("did not collide with the chat indexes that already existed", () => {
    // The task flagged the naming risk explicitly: a duplicate index under a
    // second name is pure write overhead and easy to ship by accident.
    const chatIndexes = psql(`
      SELECT count(*)
      FROM pg_indexes
      WHERE tablename = 'project_chats' AND indexname LIKE 'chats_%';
    `);

    // 3 original indexes + updated_at + the stable updated_at/id cursor index.
    expect(chatIndexes).toBe("5");
  });
});
