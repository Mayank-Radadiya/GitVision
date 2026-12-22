/**
 * Chat history management for RAG conversations
 * Stores and retrieves chat messages with project context
 */

import { db } from "@/db";
import { chatMessages } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { estimateTokens } from "@/src/lib/llm/budget";
import { logger } from "@/src/lib/logger";

export interface ChatHistoryOptions {
  /** Exclude the trailing user message if it matches the message being answered. */
  excludeLatestUserContent?: string;
}

/**
 * Get recent prior messages for LLM context (last N messages).
 *
 * Trims from the oldest end when `maxTokens` is exceeded so the most recent
 * turns always survive inside the prompt budget.
 */
export async function getRecentChatHistoryForContext(
  chatId: string,
  limit: number = 6,
  maxTokens?: number,
  options?: ChatHistoryOptions,
): Promise<string> {
  try {
    const fetchLimit = options?.excludeLatestUserContent ? limit + 1 : limit;
    const rows = await db
      .select({
        id: chatMessages.id,
        role: chatMessages.role,
        content: chatMessages.content,
      })
      .from(chatMessages)
      .where(eq(chatMessages.chatId, chatId))
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(fetchLimit);

    if (rows.length === 0) {
      return "No previous conversation.";
    }

    // Drop the latest persisted user message when regenerating so history
    // contains strictly prior turns and never duplicates the current query.
    let filtered = rows;
    if (options?.excludeLatestUserContent) {
      const target = options.excludeLatestUserContent.trim();
      if (
        filtered[0]?.role === "user" &&
        filtered[0].content.trim() === target
      ) {
        filtered = filtered.slice(1);
      }
      filtered = filtered.slice(0, limit);
    }

    if (filtered.length === 0) {
      return "No previous conversation.";
    }

    // Reverse to chronological order.
    const chronological = [...filtered].reverse();

    const formatted = chronological.map((msg) => {
      const roleLabel =
        msg.role === "user"
          ? "User"
          : msg.role === "assistant"
            ? "Assistant"
            : "System";
      const text = `${roleLabel}: ${msg.content}`;
      return { text, approxTokens: estimateTokens(text) };
    });

    // Keep the newest messages that fit within maxTokens (walk backwards).
    let included = formatted;
    if (maxTokens !== undefined && maxTokens > 0) {
      const kept: typeof formatted = [];
      let used = 0;
      for (let i = formatted.length - 1; i >= 0; i--) {
        const item = formatted[i];
        if (used + item.approxTokens > maxTokens) break;
        kept.push(item);
        used += item.approxTokens;
      }
      included = kept.reverse();
    }

    if (included.length === 0) {
      return "No previous conversation.";
    }

    return included.map((i) => i.text).join("\n\n");
  } catch (error) {
    logger.error("Error getting recent chat history", error);
    // Never leak error prose into the model prompt or query rewriter.
    return "No previous conversation.";
  }
}
