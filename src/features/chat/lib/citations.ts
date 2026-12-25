/** Repository paths are data, never URLs. Keep the stored path in viewer links. */
export function normalizeSourcePath(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 1024) return null;
  if (
    /[\u0000-\u001f\u007f\\]/.test(value) ||
    value.startsWith("//") ||
    /^[a-z][a-z\d+.-]*:/i.test(value)
  )
    return null;
  const path = value.replace(/^\.\//, "").replace(/^\//, "");
  if (
    !path ||
    path.split("/").some((part) => !part || part === "." || part === "..")
  )
    return null;
  return path;
}

export function safeSourcePaths(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  return values.filter((value): value is string => {
    const path = normalizeSourcePath(value);
    if (!path || seen.has(path)) return false;
    seen.add(path);
    return true;
  });
}

export interface SourceCitation {
  file: string;
  line?: number;
  endLine?: number;
}

/** Resolve model citations only against files actually retrieved for this reply. */
export function resolveSourceCitation(
  text: string,
  files: string[],
): SourceCitation | null {
  // Prefer an exact file match: # and : are legal repository filename data.
  const exactPath = normalizeSourcePath(text.trim());
  const exactFile =
    exactPath &&
    files.find((candidate) => normalizeSourcePath(candidate) === exactPath);
  if (exactFile) return { file: exactFile };
  const match =
    /^(.*?)(?::(?:L)?(\d+)(?:-(?:L)?(\d+))?|#L(\d+)(?:-L?(\d+))?)?$/.exec(
      text.trim(),
    );
  if (!match) return null;
  const path = normalizeSourcePath(match[1]);
  if (!path) return null;
  const file = files.find(
    (candidate) => normalizeSourcePath(candidate) === path,
  );
  if (!file) return null;
  const start = match[2] ?? match[4];
  const end = match[3] ?? match[5];
  if (!start) return { file };
  const line = Number(start);
  const endLine = end ? Number(end) : line;
  if (
    !Number.isSafeInteger(line) ||
    line < 1 ||
    line > 2147483647 ||
    !Number.isSafeInteger(endLine) ||
    endLine < line ||
    endLine > 2147483647
  )
    return null;
  return { file, line, endLine };
}

export function sourceCitationHref(
  projectId: string,
  citation: SourceCitation,
): string {
  const base = `/code-viewer/${encodeURIComponent(projectId)}?file=${encodeURIComponent(citation.file)}`;
  return citation.line
    ? `${base}&line=${citation.line}${citation.endLine && citation.endLine !== citation.line ? `-${citation.endLine}` : ""}`
    : base;
}
