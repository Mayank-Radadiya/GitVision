-- Add unified sync status tracking, commit-SHA briefing cache, and on-demand
-- AI risk analysis storage to `projects`.
--
-- Migration 0018. Purely additive and idempotent (IF NOT EXISTS / NOT VALID).
-- Matches `src/lib/project-status.ts` vocabulary:
--   queued | syncing | ready | stale | failed

ALTER TABLE "projects"
  ADD COLUMN IF NOT EXISTS "sync_status" varchar(20) NOT NULL DEFAULT 'ready',
  ADD COLUMN IF NOT EXISTS "last_sync_error" text,
  ADD COLUMN IF NOT EXISTS "last_synced_commit_sha" varchar(64),
  ADD COLUMN IF NOT EXISTS "briefing_commit_sha" varchar(64),
  ADD COLUMN IF NOT EXISTS "risk_report" jsonb,
  ADD COLUMN IF NOT EXISTS "risk_report_commit_sha" varchar(64);

ALTER TABLE "projects"
  DROP CONSTRAINT IF EXISTS "projects_sync_status_check";

ALTER TABLE "projects"
  ADD CONSTRAINT "projects_sync_status_check"
  CHECK ("sync_status" IN ('queued', 'syncing', 'ready', 'stale', 'failed'))
  NOT VALID;

ALTER TABLE "projects"
  VALIDATE CONSTRAINT "projects_sync_status_check";
