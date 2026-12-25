import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
} from "../../../../lib/trpc/init";
import { db } from "@/db";
import {
  projectChats,
  chatMessages,
  projectTables,
  projectFiles,
} from "@/db/schema";
import { eq, and, desc, lt, like, or, sql } from "drizzle-orm";
import { assertProjectOwnership } from "@/src/lib/guards";
import { parsePackageJsonDeps } from "@/src/features/chat/lib/starter-chips";
import { formatChatPreview } from "@/src/features/chat/lib/preview";
import {
  CHAT_ERROR_META,
  isChatAccountForeignKeyError,
} from "@/src/shared/lib/chat-errors";

const DEFAULT_CHAT_LIMIT = 30;
const MAX_CHAT_LIMIT = 100;
const DEFAULT_MESSAGE_LIMIT = 100;
const MAX_MESSAGE_LIMIT = 300;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Dependency names for the starter chips (F-03), read from the `package.json`
 * the tarball extractor already stored.
 *
 * `orderBy(length(fileName))` is the monorepo tie-break: a workspace has
 * `apps/web/package.json` alongside a root one, and the root is the one that
 * describes the repository. `package-lock.json` cannot match — the pattern
 * requires a path separator immediately before `package.json`.
 *
 * No ownership check: the caller reached this with a chat row already filtered
 * on `project_chats.user_id`, and that row carries the project id.
 */
async function getProjectDependencies(projectId: string): Promise<string[]> {
  const [manifest] = await db
    .select({ code: projectFiles.code })
    .from(projectFiles)
    .where(
      and(
        eq(projectFiles.projectId, projectId),
        or(
          eq(projectFiles.fileName, "package.json"),
          like(projectFiles.fileName, "%/package.json"),
        ),
      ),
    )
    .orderBy(sql`length(${projectFiles.fileName})`)
    .limit(1);

  return parsePackageJsonDeps(manifest?.code);
}

export const chatRouter = createTRPCRouter({
  create: protectedProcedure
    .input(
      z.object({
        type: z.enum(["project", "general"]),
        projectId: z.uuid().optional(),
        title: z.string().max(255).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (input.type === "project" && !input.projectId) {
        // A TRPCError with a specific code, not a bare Error: tRPC turns a bare
        // Error into INTERNAL_SERVER_ERROR, which is the one code the formatter
        // masks in production — so a plain validation failure reached the user
        // as an opaque "An error occurred".
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Project ID required for project chats",
        });
      }

      // Tenant isolation: never link a chat to a project the user doesn't own
      if (input.type === "project" && input.projectId) {
        try {
          await assertProjectOwnership(input.projectId, ctx.userId);
        } catch {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Project not found or you do not have permission",
          });
        }
      }

      try {
        const [chat] = await db
          .insert(projectChats)
          .values({
            projectId: input.type === "project" ? input.projectId! : null,
            userId: ctx.userId,
            type: input.type,
            title:
              input.title ??
              (input.type === "general" ? "General Chat" : "Project Chat"),
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .returning();

        return chat;
      } catch (error) {
        if (isChatAccountForeignKeyError(error)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: CHAT_ERROR_META.account_not_ready.message,
          });
        }
        throw error;
      }
    }),

  getAll: protectedProcedure
    .input(
      z
        .object({
          type: z.enum(["project", "general", "all"]).optional().default("all"),
          projectId: z.uuid().optional(),
          search: z.string().trim().max(120).optional(),
          limit: z
            .number()
            .int()
            .min(1)
            .max(MAX_CHAT_LIMIT)
            .default(DEFAULT_CHAT_LIMIT),
          // Keyset cursor: updatedAt (+ optional id tie-breaker) of the last row.
          cursor: z.iso.datetime().optional(),
          cursorId: z.uuid().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const type = input?.type ?? "all";
      const limit = input?.limit ?? DEFAULT_CHAT_LIMIT;
      const conditions = [eq(projectChats.userId, ctx.userId)];

      if (type === "project") {
        conditions.push(eq(projectChats.type, "project"));
      } else if (type === "general") {
        conditions.push(eq(projectChats.type, "general"));
      }

      if (input?.projectId) {
        conditions.push(eq(projectChats.projectId, input.projectId));
      }

      if (input?.search) {
        const pattern = `%${escapeLike(input.search)}%`;
        const searchCond = or(
          sql`${projectChats.title} ILIKE ${pattern} ESCAPE '\\'`,
          sql`${projectTables.projectName} ILIKE ${pattern} ESCAPE '\\'`,
          sql`EXISTS (
            SELECT 1
            FROM ${chatMessages}
            WHERE ${chatMessages.chatId} = ${projectChats.id}
              AND ${chatMessages.content} ILIKE ${pattern} ESCAPE '\\'
          )`,
        );
        if (searchCond) conditions.push(searchCond);
      }

      if (input?.cursor) {
        const cursorDate = new Date(input.cursor);
        if (input.cursorId) {
          const tieCond = or(
            lt(projectChats.updatedAt, cursorDate),
            and(
              eq(projectChats.updatedAt, cursorDate),
              lt(projectChats.id, input.cursorId),
            ),
          );
          if (tieCond) conditions.push(tieCond);
        } else {
          conditions.push(lt(projectChats.updatedAt, cursorDate));
        }
      }

      // Single query with project metadata, message count, and a single
      // LEFT JOIN LATERAL for the latest message preview + role (served by
      // `messages_chat_id_created_at_id_idx` with zero N+1).
      const rows = await db
        .select({
          id: projectChats.id,
          title: projectChats.title,
          type: projectChats.type,
          projectId: projectChats.projectId,
          projectName: projectTables.projectName,
          updatedAt: projectChats.updatedAt,
          messageCount: sql<number>`(
            SELECT count(*)::int
            FROM ${chatMessages}
            WHERE ${chatMessages.chatId} = ${projectChats.id}
          )`.mapWith(Number),
          lastMessageRaw: sql<string | null>`last_msg.content`,
          lastMessageRole: sql<string | null>`last_msg.role`,
        })
        .from(projectChats)
        .leftJoin(projectTables, eq(projectChats.projectId, projectTables.id))
        .leftJoin(
          sql`LATERAL (
            SELECT left(${chatMessages.content}, 240) AS content,
                   ${chatMessages.role} AS role
            FROM ${chatMessages}
            WHERE ${chatMessages.chatId} = ${projectChats.id}
            ORDER BY ${chatMessages.createdAt} DESC, ${chatMessages.id} DESC
            LIMIT 1
          ) AS last_msg`,
          sql`true`,
        )
        .where(and(...conditions))
        .orderBy(desc(projectChats.updatedAt), desc(projectChats.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const pageRows = hasMore ? rows.slice(0, limit) : rows;
      const items = pageRows.map((row) => ({
        id: row.id,
        title: row.title,
        type: row.type,
        projectId: row.projectId,
        projectName: row.projectName,
        messageCount: row.messageCount,
        previewSnippet: formatChatPreview(row.lastMessageRaw),
        lastMessageRole: row.lastMessageRole,
        updatedAt: row.updatedAt,
      }));
      const last = items[items.length - 1];

      return {
        items,
        nextCursor: hasMore && last ? last.updatedAt.toISOString() : null,
        nextCursorId: hasMore && last ? last.id : null,
      };
    }),

  // Fetch just the distinct paths for long conversations. Opening the
  // sources panel should not load every page of Markdown into the client.
  getSources: protectedProcedure
    .input(z.object({ chatId: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const [chat] = await db
        .select({
          paths: sql<string[]>`(
            SELECT coalesce(jsonb_agg(DISTINCT source.path), '[]'::jsonb)
            FROM ${chatMessages}
            CROSS JOIN LATERAL jsonb_array_elements_text(
              CASE WHEN jsonb_typeof(${chatMessages.relatedFiles}) = 'array'
                THEN ${chatMessages.relatedFiles} ELSE '[]'::jsonb END
            ) AS source(path)
            WHERE ${chatMessages.chatId} = ${input.chatId}
              AND ${chatMessages.role} = 'assistant'
              AND source.path IS NOT NULL
          )`,
        })
        .from(projectChats)
        .where(
          and(
            eq(projectChats.id, input.chatId),
            eq(projectChats.userId, ctx.userId),
            eq(projectChats.type, "project"),
          ),
        )
        .limit(1);

      if (!chat) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found" });
      }
      return chat.paths;
    }),

  getTitle: protectedProcedure
    .input(z.object({ chatId: z.uuid() }))
    .query(async ({ input, ctx }) => {
      const [chat] = await db
        .select({
          id: projectChats.id,
          title: projectChats.title,
        })
        .from(projectChats)
        .where(
          and(
            eq(projectChats.id, input.chatId),
            eq(projectChats.userId, ctx.userId),
          ),
        )
        .limit(1);

      if (!chat) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found" });
      }

      return chat;
    }),

  getById: protectedProcedure
    .input(
      z.object({
        chatId: z.uuid(),
        messageLimit: z
          .number()
          .int()
          .min(1)
          .max(MAX_MESSAGE_LIMIT)
          .default(DEFAULT_MESSAGE_LIMIT),
      }),
    )
    .query(async ({ input, ctx }) => {
      // The page needs the project name too, so join it in rather than making
      // the caller run a second query for a key the chat row already carries.
      // `languages` rides the same join: the empty chat state renders
      // project-specific starter chips (F-03) and would otherwise open a second
      // round trip for a column the joined row already has.
      const [chat] = await db
        .select({
          id: projectChats.id,
          projectId: projectChats.projectId,
          type: projectChats.type,
          title: projectChats.title,
          createdAt: projectChats.createdAt,
          updatedAt: projectChats.updatedAt,
          projectName: projectTables.projectName,
          languages: projectTables.languages,
          embeddingStatus: projectTables.embeddingStatus,
          embeddingError: projectTables.embeddingError,
        })
        .from(projectChats)
        .leftJoin(projectTables, eq(projectChats.projectId, projectTables.id))
        .where(
          and(
            eq(projectChats.id, input.chatId),
            eq(projectChats.userId, ctx.userId),
          ),
        )
        .limit(1);

      if (!chat) {
        // Same reason as the throw in `create` above. Note the message is safe
        // to surface: it says nothing about whether the chat exists but belongs
        // to someone else, which is what the `userId` predicate already folds
        // into a single "not found".
        throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found" });
      }

      // Take the newest N messages (tie-broken by id), then flip them back to
      // chronological order so the AI SDK sees the conversation in order.
      // Narrow column projection avoids shipping redundant `chatId` per message.
      const newest = await db
        .select({
          id: chatMessages.id,
          role: chatMessages.role,
          content: chatMessages.content,
          relatedFiles: chatMessages.relatedFiles,
          createdAt: chatMessages.createdAt,
        })
        .from(chatMessages)
        .where(eq(chatMessages.chatId, input.chatId))
        .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
        .limit(input.messageLimit + 1);

      const hasMoreMessages = newest.length > input.messageLimit;
      const slice = hasMoreMessages
        ? newest.slice(0, input.messageLimit)
        : newest;
      const ordered = [...slice].reverse();
      const oldest = ordered[0];

      // Dependency names only feed the empty-state starter chips (F-03).
      // Skip the manifest query whenever the thread already has messages.
      const dependencies =
        ordered.length === 0 && chat.projectId
          ? await getProjectDependencies(chat.projectId)
          : [];

      // The UI wants language *names*; `color`/`size`/`percentage` are a
      // rendering detail of the overview widget. Ordered by share so the
      // architecture chip names the dominant stack deterministically.
      const languageNames = [...(chat.languages ?? [])]
        .sort((a, b) => b.percentage - a.percentage)
        .map((l) => l.name);

      return {
        ...chat,
        languages: languageNames,
        dependencies,
        messages: ordered,
        hasMoreMessages,
        messageLimit: input.messageLimit,
        oldestCursor:
          hasMoreMessages && oldest
            ? {
                createdAt: oldest.createdAt.toISOString(),
                id: oldest.id,
              }
            : null,
      };
    }),

  getMessages: protectedProcedure
    .input(
      z.object({
        chatId: z.uuid(),
        beforeCreatedAt: z.iso.datetime(),
        beforeId: z.uuid(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_MESSAGE_LIMIT)
          .default(DEFAULT_MESSAGE_LIMIT),
      }),
    )
    .query(async ({ input, ctx }) => {
      // Tenant isolation: confirm the chat belongs to the caller before
      // returning any older messages (404 on missing or foreign chat).
      const [chat] = await db
        .select({ id: projectChats.id })
        .from(projectChats)
        .where(
          and(
            eq(projectChats.id, input.chatId),
            eq(projectChats.userId, ctx.userId),
          ),
        )
        .limit(1);

      if (!chat) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found" });
      }

      const cursorDate = new Date(input.beforeCreatedAt);
      const older = await db
        .select({
          id: chatMessages.id,
          role: chatMessages.role,
          content: chatMessages.content,
          relatedFiles: chatMessages.relatedFiles,
          createdAt: chatMessages.createdAt,
        })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.chatId, input.chatId),
            or(
              lt(chatMessages.createdAt, cursorDate),
              and(
                eq(chatMessages.createdAt, cursorDate),
                lt(chatMessages.id, input.beforeId),
              ),
            ),
          ),
        )
        .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
        .limit(input.limit + 1);

      const hasMoreMessages = older.length > input.limit;
      const slice = hasMoreMessages ? older.slice(0, input.limit) : older;
      const ordered = [...slice].reverse();
      const oldest = ordered[0];

      return {
        messages: ordered,
        hasMoreMessages,
        oldestCursor:
          hasMoreMessages && oldest
            ? {
                createdAt: oldest.createdAt.toISOString(),
                id: oldest.id,
              }
            : null,
      };
    }),

  delete: protectedProcedure
    .input(z.object({ chatId: z.uuid() }))
    .mutation(async ({ input, ctx }) => {
      // `.returning()` is what makes the answer honest. Without it the DELETE
      // is fire-and-forget, and `{ success: true }` claimed a chat was gone
      // when the statement may well have matched nothing.
      //
      // `userId` stays in the same WHERE rather than becoming a second query,
      // and a miss stays a miss. "Not yours" and "not there" are both a single
      // zero-row delete and both answer `deleted: false`: telling them apart
      // would be an existence oracle, letting a caller enumerate chat ids and
      // learn which are real. This matches `getById`, which already folds
      // "exists but is somebody else's" into the same NOT_FOUND.
      const deleted = await db
        .delete(projectChats)
        .where(
          and(
            eq(projectChats.id, input.chatId),
            eq(projectChats.userId, ctx.userId),
          ),
        )
        .returning({ id: projectChats.id });
      return { success: true, deleted: deleted.length > 0 };
    }),

  rename: protectedProcedure
    .input(
      z.object({
        chatId: z.uuid(),
        title: z.string().trim().min(1).max(255),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      // Same answer-shape honesty as `delete`: `.returning()` tells a real
      // rename from a miss, and a miss stays a miss so "not yours" and "not
      // there" both answer `renamed: false` instead of leaking existence.
      //
      // `updatedAt` moves with the rename so the renamed chat resurfaces at
      // the top of the getAll ordering — the title is the freshest signal
      // the user has about what the conversation holds.
      const renamed = await db
        .update(projectChats)
        .set({ title: input.title, updatedAt: new Date() })
        .where(
          and(
            eq(projectChats.id, input.chatId),
            eq(projectChats.userId, ctx.userId),
          ),
        )
        .returning({ id: projectChats.id });
      return { success: true, renamed: renamed.length > 0 };
    }),
});
