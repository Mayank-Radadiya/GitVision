# 0016 — Chat & embedding integrity constraints and composite indexes

## 1. What this migration adds

- Deduplicates any pre-existing duplicate `(file_id, chunk_index)` rows in `code_embeddings`, keeping the newest row (`updated_at`, then `id`), and adds `UNIQUE INDEX code_embeddings_file_id_chunk_index_unique (file_id, chunk_index)` so overlapping re-index or retry runs cannot create duplicate chunks.
- Adds `INDEX messages_chat_id_created_at_id_idx (chat_id, created_at, id)` on `chat_messages` to serve deterministic tie-broken pagination (`chat.getById` / `chat.getMessages`) and LLM history loading without sorting every message in the chat.
- Adds validated CHECK constraints using `NOT VALID` + `VALIDATE`:
  - `project_chats_type_check`: `type IN ('project', 'general')`
  - `project_chats_type_project_id_check`: general chats must have `project_id IS NULL`; project chats must have `project_id IS NOT NULL`
  - `chat_messages_role_check`: `role IN ('user', 'assistant', 'system')`

## 2. Why this preserves existing data

No table or column is dropped, and no user/project/chat/message data is deleted. Only exact duplicate `(file_id, chunk_index)` embedding rows (if any exist) are collapsed to the newest copy before enforcing uniqueness.
