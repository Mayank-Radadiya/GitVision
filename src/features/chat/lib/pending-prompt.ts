/**
 * Client-only helpers for:
 * 1. One-time first-message handoff from `/chat` to `/chat/[chatId]` via
 *    sessionStorage (consumed immediately so refresh never double-charges).
 * 2. Remembering the user's last selected repository in localStorage safely
 *    without hydration mismatches.
 */

const PENDING_PROMPT_PREFIX = "gitvision:pending-chat-prompt:";
const LAST_PROJECT_KEY = "gitvision:last-chat-project-id";

// Preserve a full prompt across client-side navigation if tab storage is
// blocked or full. Never put repository code in the URL or server logs.
let fallback: { chatId: string; prompt: string } | null = null;

export function stashPendingChatPrompt(
  chatId: string,
  prompt: string,
): boolean {
  if (typeof window === "undefined") return false;
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  try {
    fallback = null;
    window.sessionStorage.setItem(`${PENDING_PROMPT_PREFIX}${chatId}`, trimmed);
    return true;
  } catch {
    fallback = { chatId, prompt: trimmed };
    return true;
  }
}

export function consumePendingChatPrompt(chatId: string): string | null {
  if (typeof window === "undefined") return null;
  if (fallback?.chatId === chatId) {
    const { prompt } = fallback;
    fallback = null;
    return prompt;
  }
  const key = `${PENDING_PROMPT_PREFIX}${chatId}`;
  try {
    const value = window.sessionStorage.getItem(key);
    if (value !== null) {
      window.sessionStorage.removeItem(key);
    }
    const trimmed = value?.trim() ?? "";
    return trimmed || null;
  } catch {
    return null;
  }
}

export function readLastProjectId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function writeLastProjectId(projectId: string): void {
  if (typeof window === "undefined") return;
  try {
    if (projectId) {
      window.localStorage.setItem(LAST_PROJECT_KEY, projectId);
    } else {
      window.localStorage.removeItem(LAST_PROJECT_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing restrictions.
  }
}
