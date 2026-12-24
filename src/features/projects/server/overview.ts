import { logger } from "@/src/lib/logger";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { projectTables as projects, issuesTable as issues } from "@/db/schema";
import type { ProjectWindow } from "../components/project-view/workspace-navigation";
import { activityBounds, buildActivity, readiness } from "./overview-logic";
import type { OverviewShell, SectionResult } from "../types/overview.types";

// The shell is the ownership gate for both SSR and individual section reads.
// Return only fields used in the workspace. Never serialize raw worker errors.
export async function getOverviewShell(projectId: string, userId: string) {
  const [row] = await db
    .select({
      projectId: projects.id,
      projectName: projects.projectName,
      githubUrl: projects.githubUrl,
      createdAt: projects.createdAt,
      lastSyncedAt: projects.lastSyncedAt,
      syncStatus: projects.syncStatus,
      embeddingStatus: projects.embeddingStatus,
      lastSyncedCommitSha: projects.lastSyncedCommitSha,
      progress: projects.embeddingProgress,
      lastAttempt: projects.lastEmbeddingAttempt,
      hasError: sql<boolean>`(last_sync_error IS NOT NULL OR (embedding_status = 'completed' AND embedding_error IS NOT NULL))`,
      primaryLanguage: sql<string | null>`languages->0->>'name'`,
    })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.ownerId, userId)))
    .limit(1);
  if (!row) return null;
  const {
    createdAt,
    lastSyncedAt,
    lastAttempt,
    lastSyncedCommitSha,
    ...details
  } = row;
  const syncVersion = [
    lastSyncedAt?.getTime(),
    lastSyncedCommitSha,
    lastAttempt?.getTime(),
    row.embeddingStatus,
    row.syncStatus === "failed" || row.syncStatus === "stale"
      ? row.syncStatus
      : "",
    row.hasError,
  ].join("/");
  return {
    ...details,
    createdAt: createdAt.toISOString(),
    lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
    syncVersion,
    asOf: new Date().toISOString(),
  };
}

export async function getActivity(
  shell: OverviewShell,
  days: ProjectWindow,
  userId: string,
) {
  const data = await getOwnedActivity(
    shell.projectId,
    userId,
    days,
    new Date(shell.asOf),
  );
  if (!data) throw new Error("Project unavailable");
  return data;
}

// API range switches verify ownership and aggregate in the same statement.
export async function getOwnedActivity(
  projectId: string,
  userId: string,
  days: ProjectWindow,
  now = new Date(),
) {
  const bounds = activityBounds(days, now);
  // author_date stores UTC wall time. Both final buckets stop at the same
  // time of day. A left join keeps the history facts for a quiet window.
  const { rows } = await db.execute<{
    date: string | null;
    commits: number;
    recorded: number;
    imported: number;
    latest: string | null;
  }>(sql`
    WITH history AS (
      SELECT p.total_commits AS imported, COUNT(c.id)::int AS recorded, MAX(author_date) FILTER (WHERE author_date <= ${bounds.currentEnd}::timestamp) AS latest
      FROM projects p LEFT JOIN commits c ON c.project_id=p.id
      WHERE p.id=${projectId} AND p.owner_id=${userId}
      GROUP BY p.id
    ), days AS (
      SELECT author_date::date::text AS date, count(*)::int AS commits
      FROM commits WHERE project_id=${projectId} AND EXISTS (SELECT 1 FROM history)
        AND ((author_date BETWEEN ${bounds.currentStart}::timestamp AND ${bounds.currentEnd}::timestamp)
          OR (author_date BETWEEN ${bounds.previousStart}::timestamp AND ${bounds.previousEnd}::timestamp))
      GROUP BY author_date::date
    )
    SELECT days.*, imported, recorded, to_char(latest,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS latest
    FROM history LEFT JOIN days ON true`);
  if (!rows.length) return null;
  return buildActivity(
    days,
    bounds,
    rows.flatMap((r) => (r.date ? [{ date: r.date, commits: r.commits }] : [])),
    rows[0].recorded,
    rows[0].imported,
    rows[0].latest,
  );
}

export async function getBacklog(shell: OverviewShell) {
  const count = (pr: boolean, state: "open" | "closed") =>
    sql<number>`count(*) filter (where ${issues.isPullRequest}=${pr} and ${issues.state}=${state})::int`;
  const [work] = await db
    .select({
      openIssues: count(false, "open"),
      closedIssues: count(false, "closed"),
      openPullRequests: count(true, "open"),
      closedPullRequests: count(true, "closed"),
    })
    .from(issues)
    .where(eq(issues.projectId, shell.projectId));
  return work;
}

export async function getCoverage(shell: OverviewShell) {
  // Match the worker's blank-file test and versioned full-source hash.
  // A failed incremental embed can leave chunks from a previous revision.
  const trimChars =
    " \t\n\r\f\v\u00a0\ufeff\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000";
  const {
    rows: [coverage],
  } = await db.execute<{
    storedFiles: number;
    eligibleFiles: number;
    indexedFiles: number;
    latestIndexedAt: string | null;
  }>(sql`
    WITH chunks AS (
      SELECT file_id,max(updated_at) last_write FROM code_embeddings
      WHERE project_id=${shell.projectId} GROUP BY file_id
    ), files AS MATERIALIZED (
      SELECT btrim(f.code,${trimChars}) <> '' AS eligible,
        CASE WHEN c.file_id IS NOT NULL AND f.hash=encode(sha256(convert_to(f.code || 'v1','UTF8')),'hex')
          THEN c.last_write END AS verified
      FROM project_files f LEFT JOIN chunks c ON c.file_id=f.id
      WHERE f.project_id=${shell.projectId}
    )
    SELECT count(*)::int AS "storedFiles",count(*) FILTER(WHERE eligible)::int AS "eligibleFiles",
      count(verified) FILTER(WHERE eligible)::int AS "indexedFiles",
      to_char(max(verified) FILTER(WHERE eligible),'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "latestIndexedAt"
    FROM files`);
  return {
    ...coverage,
    ...readiness(shell, coverage.eligibleFiles, coverage.indexedFiles),
  };
}

export async function getSnapshot(shell: OverviewShell) {
  const {
    rows: [facts],
  } = await db.execute<{
    recordedAuthors: number;
    recordedCommits: number;
    lastCommitAt: string | null;
    fileLanguages: { language: string; files: number }[];
    recent: { hash: string; message: string; date: string }[];
  }>(sql`
    SELECT count(distinct nullif(nullif(lower(trim(author_email)),''),'unknown@example.com'))::int AS "recordedAuthors",
      count(*)::int AS "recordedCommits",
      to_char(max(author_date),'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastCommitAt",
      (SELECT coalesce(json_agg(l),'[]') FROM (
        SELECT language,count(*)::int AS files FROM project_files
        WHERE project_id=${shell.projectId} AND language IS NOT NULL AND language <> 'unknown'
        GROUP BY language ORDER BY files DESC,language LIMIT 3
      ) l) AS "fileLanguages",
      (SELECT coalesce(json_agg(r),'[]') FROM (
        SELECT commit_hash AS hash,left(split_part(commit_message,chr(10),1),120) AS message,
          to_char(author_date,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS date
        FROM commits WHERE project_id=${shell.projectId} AND author_date<=${shell.asOf}::timestamp
        ORDER BY author_date DESC,id DESC LIMIT 3
      ) r) AS recent
    FROM commits WHERE project_id=${shell.projectId} AND author_date<=${shell.asOf}::timestamp`);
  return facts;
}

export async function sectionResult<T>(
  promise: Promise<T>,
): Promise<SectionResult<T>> {
  try {
    return { ok: true, data: await promise };
  } catch (error) {
    logger.error(
      "Overview section failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return { ok: false };
  }
}
