-- Integrity constraints and composite indexes for chat & code embeddings.
--
-- Migration 0016. Safe on non-empty databases: deduplicates any duplicate
-- (file_id, chunk_index) rows keeping the newest record before creating the
-- unique index, and adds CHECK constraints using NOT VALID + VALIDATE so
-- reads/writes are never blocked for a full-table scan.

-- 1. Deduplicate duplicate chunk rows (keeps latest updated_at/id) before
--    enforcing uniqueness on (file_id, chunk_index).
DELETE FROM "code_embeddings" a
USING "code_embeddings" b
WHERE a."file_id" = b."file_id"
  AND a."chunk_index" = b."chunk_index"
  AND (
    a."updated_at" < b."updated_at"
    OR (a."updated_at" = b."updated_at" AND a."id" < b."id")
  );

CREATE UNIQUE INDEX IF NOT EXISTS "code_embeddings_file_id_chunk_index_unique"
  ON "code_embeddings" ("file_id", "chunk_index");

-- 2. Composite index for deterministic keyset pagination of chat messages
--    (ORDER BY created_at DESC, id DESC) and recent-history context loading.
CREATE INDEX IF NOT EXISTS "messages_chat_id_created_at_id_idx"
  ON "chat_messages" ("chat_id", "created_at", "id");

-- 3. Enum-equivalent CHECK constraints for chat types, chat/project linkage,
--    and message roles.
ALTER TABLE "project_chats"
  DROP CONSTRAINT IF EXISTS "project_chats_type_check";

ALTER TABLE "project_chats"
  ADD CONSTRAINT "project_chats_type_check"
  CHECK ("type" IN ('project', 'general'))
  NOT VALID;

ALTER TABLE "project_chats"
  VALIDATE CONSTRAINT "project_chats_type_check";

ALTER TABLE "project_chats"
  DROP CONSTRAINT IF EXISTS "project_chats_type_project_id_check";

ALTER TABLE "project_chats"
  ADD CONSTRAINT "project_chats_type_project_id_check"
  CHECK (
    ("type" = 'general' AND "project_id" IS NULL)
    OR ("type" = 'project' AND "project_id" IS NOT NULL)
  )
  NOT VALID;

ALTER TABLE "project_chats"
  VALIDATE CONSTRAINT "project_chats_type_project_id_check";

ALTER TABLE "chat_messages"
  DROP CONSTRAINT IF EXISTS "chat_messages_role_check";

ALTER TABLE "chat_messages"
  ADD CONSTRAINT "chat_messages_role_check"
  CHECK ("role" IN ('user', 'assistant', 'system'))
  NOT VALID;

ALTER TABLE "chat_messages"
  VALIDATE CONSTRAINT "chat_messages_role_check";
