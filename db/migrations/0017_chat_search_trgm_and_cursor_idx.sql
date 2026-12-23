-- Additive search & keyset pagination indexes for /chat.
--
-- Migration 0017. Purely additive: keeps existing `chats_user_id_updated_at_idx`
-- intact and never drops/renames tables or columns.
-- Enables `pg_trgm` so ILIKE substring searches on chat titles, project names,
-- and message bodies can use GIN trigram indexes instead of sequential scans.
--
-- NOTE: In production with large tables, apply CREATE INDEX statements with
-- CONCURRENTLY outside a transaction block if you want zero write blocking.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Keyset cursor index matching ORDER BY updated_at DESC, id DESC
CREATE INDEX IF NOT EXISTS "chats_user_id_updated_at_id_idx"
  ON "project_chats" ("user_id", "updated_at" DESC, "id" DESC);

-- 2. Trigram GIN indexes for ILIKE search in chat.getAll
CREATE INDEX IF NOT EXISTS "project_chats_title_trgm_idx"
  ON "project_chats" USING gin ("title" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "projects_name_trgm_idx"
  ON "projects" USING gin ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "chat_messages_content_trgm_idx"
  ON "chat_messages" USING gin ("content" gin_trgm_ops);
