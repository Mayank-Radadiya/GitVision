/**
 * Clean, single-line preview snippet formatter for conversation history rows.
 * Strips markdown syntax and boilerplate assistant openings so rows show real
 * substance instead of filler like "AI: Based on the codebase provided in...".
 */

const BOILERPLATE_PREFIXES: RegExp[] = [
  /^(?:ai|assistant)\s*:\s*/i,
  /^based on (?:the )?(?:provided |available )?(?:codebase|code context|code|context|repository|repo|files|source code)(?: provided(?: in[^,:.]*)?)?[,:\s—-]+/i,
  /^according to (?:the )?(?:provided )?(?:codebase|code context|repository|repo|files)[,:\s—-]+/i,
  /^(?:sure|certainly|of course|absolutely|great question|happy to help)[!.,:\s—-]+/i,
  /^let me (?:explain|walk you through|break down|check|look into|summarize)[^.:\n]*[.:]\s*/i,
  /^(?:here(?:'s| is) (?:a |an |the )?(?:quick |brief |short |concise |detailed )?(?:summary|overview|explanation|breakdown|answer)(?: of [^:\n]*)?[:—-]\s*)/i,
];

function stripMarkdown(input: string): string {
  return (
    input
      // Remove fenced code block markers, keeping any inline hint minimal
      .replace(/```[\w.+#-]*\n?/g, " ")
      // Strip inline code backticks
      .replace(/`([^`]*)`/g, "$1")
      // Replace markdown images with alt text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      // Replace markdown links with label text
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      // Remove heading markers, blockquotes, horizontal rules, list markers
      .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)/gm, "")
      .replace(/^\s*[-*_]{3,}\s*$/gm, " ")
      // Strip bold/strikethrough delimiters and word-boundary emphasis markers
      // without mangling snake_case identifiers (e.g. `user_id`, `updated_at`).
      .replace(/(\*\*|~~)/g, "")
      .replace(/(?<!\w)__(.+?)__(?!\w)/g, "$1")
      .replace(/(?<!\w)_(.+?)_(?!\w)/g, "$1")
      .replace(/(?<!\w)\*(?!\s)(.+?)(?<!\s)\*(?!\w)/g, "$1")
      // Collapse whitespace
      .replace(/\s+/g, " ")
      .trim()
  );
}

export function formatChatPreview(
  raw: string | null | undefined,
  options?: { maxLength?: number },
): string {
  if (!raw) return "";
  const maxLength = options?.maxLength ?? 120;

  let text = stripMarkdown(raw);
  if (!text) return "";

  // Strip up to 4 stacked boilerplate openings (e.g. "AI: Sure! Based on the codebase...")
  for (let i = 0; i < 4; i++) {
    let matched = false;
    for (const pattern of BOILERPLATE_PREFIXES) {
      const stripped = text.replace(pattern, "").trim();
      if (stripped !== text && stripped.length > 0) {
        text = stripped;
        matched = true;
        break;
      }
    }
    if (!matched) break;
  }

  // Capitalize first letter if stripping a prefix left a lowercase word
  if (text.length > 0 && /^[a-z]/.test(text)) {
    text = text[0].toUpperCase() + text.slice(1);
  }

  if (text.length <= maxLength) return text;

  const sliced = text.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace > maxLength * 0.65 ? lastSpace : maxLength;
  return `${sliced.slice(0, boundary).trimEnd()}…`;
}
