-- Additive only. Existing projects receive metadata on their next sync.
-- Legacy processing runs have no token and cannot settle a newly claimed run.
ALTER TABLE "projects"
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "default_branch" varchar(255),
  ADD COLUMN IF NOT EXISTS "embedding_claim_id" varchar(255);
