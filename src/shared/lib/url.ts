/**
 * Validates that an external URL uses an allowed HTTP(S) protocol so
 * user- or database-supplied links can never render `javascript:`, `data:`,
 * or other executable schemes.
 */
export function safeExternalUrl(
  raw: string | null | undefined,
  options?: { stripGitSuffix?: boolean },
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (options?.stripGitSuffix) {
      parsed.pathname = parsed.pathname.replace(/\.git\/?$/i, "");
    }
    return parsed.toString().replace(/\/$/, trimmed.endsWith("/") ? "/" : "");
  } catch {
    return null;
  }
}

function safeRepoBaseUrl(raw: string | null | undefined): string | null {
  const safe = safeExternalUrl(raw, { stripGitSuffix: true });
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Builds a validated GitHub blob URL for a repo-relative file path.
 * Returns `null` when `githubUrl` is missing or not an HTTP(S) URL.
 */
export function safeGitHubBlobUrl(
  githubUrl: string | null | undefined,
  filePath: string,
): string | null {
  const base = safeRepoBaseUrl(githubUrl);
  if (!base) return null;
  const encodedPath = filePath
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  return `${base}/blob/HEAD/${encodedPath}`;
}

/**
 * Builds a validated URL under a repository base URL (e.g. `/commit/<sha>`,
 * `/issues/<n>`, `/pull/<n>`). Returns `null` when `repoUrl` is missing or
 * uses an unsafe protocol.
 */
export function safeRepoPathUrl(
  repoUrl: string | null | undefined,
  ...segments: (string | number)[]
): string | null {
  const base = safeRepoBaseUrl(repoUrl);
  if (!base) return null;
  const suffix = segments
    .map((segment) => encodeURIComponent(String(segment)))
    .join("/");
  return `${base}/${suffix}`;
}

/**
 * Allows relative in-page/app links (`#...`, `/...`) or HTTP(S) external URLs
 * inside markdown renderers while rejecting `javascript:`, `data:`, etc.
 */
export function safeMarkdownHref(href: string | null | undefined): string | undefined {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith("#") ||
    (trimmed.startsWith("/") &&
      !trimmed.startsWith("//") &&
      !trimmed.startsWith("/\\"))
  ) {
    return trimmed;
  }
  return safeExternalUrl(trimmed) ?? undefined;
}
