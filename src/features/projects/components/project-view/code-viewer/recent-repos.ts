/**
 * Cross-repository "Recently viewed files" persistence for /code-viewer.
 *
 * Stored client-side in localStorage so jumping back into a file from the
 * repo picker works immediately without adding a DB table or extra query.
 */

export interface GlobalRecentFile {
  projectId: string;
  projectName: string;
  path: string;
  language: string;
  viewedAt: number;
}

const STORAGE_KEY = "gitvision:recent-files:v1";
const MAX_GLOBAL_RECENT = 8;

function isValidEntry(value: unknown): value is GlobalRecentFile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.projectId === "string" &&
    candidate.projectId.length > 0 &&
    typeof candidate.projectName === "string" &&
    typeof candidate.path === "string" &&
    candidate.path.length > 0 &&
    typeof candidate.language === "string" &&
    typeof candidate.viewedAt === "number" &&
    Number.isFinite(candidate.viewedAt)
  );
}

export function readGlobalRecentFiles(): GlobalRecentFile[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).slice(0, MAX_GLOBAL_RECENT);
  } catch {
    return [];
  }
}

export function recordGlobalRecentFile(entry: Omit<GlobalRecentFile, "viewedAt">): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const existing = readGlobalRecentFiles();
    const next: GlobalRecentFile[] = [
      { ...entry, viewedAt: Date.now() },
      ...existing.filter(
        (item) =>
          !(item.projectId === entry.projectId && item.path === entry.path),
      ),
    ].slice(0, MAX_GLOBAL_RECENT);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode / quota errors must never disrupt browsing.
  }
}
