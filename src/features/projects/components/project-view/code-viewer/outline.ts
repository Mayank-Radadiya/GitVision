/**
 * Code Viewer — lightweight symbol outline extractor.
 *
 * Scans source text line-by-line for top-level and common class/module
 * declarations (functions, classes, interfaces, types, enums, exported
 * constants) so the Outline tab stays instant with zero AST parser cost.
 */

export type SymbolKind =
  | "function"
  | "class"
  | "interface"
  | "type"
  | "const"
  | "enum"
  | "method";

export interface OutlineSymbol {
  name: string;
  kind: SymbolKind;
  /** 1-based line number in the file. */
  line: number;
}

const TS_JS_PATTERNS: ReadonlyArray<{ kind: SymbolKind; regex: RegExp }> = [
  {
    kind: "function",
    regex: /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*[<(]/,
  },
  {
    kind: "class",
    regex: /^\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)\b/,
  },
  {
    kind: "interface",
    regex: /^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)\b/,
  },
  {
    kind: "type",
    regex: /^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=/,
  },
  {
    kind: "enum",
    regex: /^\s*(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)\b/,
  },
  {
    kind: "const",
    regex: /^\s*export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=/,
  },
];

const PYTHON_PATTERNS: ReadonlyArray<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: "class", regex: /^\s*class\s+([A-Za-z_]\w*)\b/ },
  { kind: "function", regex: /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/ },
];

const GO_PATTERNS: ReadonlyArray<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: "function", regex: /^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)\s*\(/ },
  { kind: "type", regex: /^\s*type\s+([A-Za-z_]\w*)\s+(?:struct|interface)\b/ },
];

const RUST_PATTERNS: ReadonlyArray<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: "function", regex: /^\s*(?:pub(?:\([^)]+\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)\s*[<(]/ },
  { kind: "class", regex: /^\s*(?:pub(?:\([^)]+\))?\s+)?struct\s+([A-Za-z_]\w*)\b/ },
  { kind: "enum", regex: /^\s*(?:pub(?:\([^)]+\))?\s+)?enum\s+([A-Za-z_]\w*)\b/ },
  { kind: "interface", regex: /^\s*(?:pub(?:\([^)]+\))?\s+)?trait\s+([A-Za-z_]\w*)\b/ },
];

const JAVA_PATTERNS: ReadonlyArray<{ kind: SymbolKind; regex: RegExp }> = [
  {
    kind: "class",
    regex: /^\s*(?:public|private|protected)?\s*(?:abstract|final|static)?\s*class\s+([A-Za-z_]\w*)\b/,
  },
  {
    kind: "interface",
    regex: /^\s*(?:public|private|protected)?\s*interface\s+([A-Za-z_]\w*)\b/,
  },
  {
    kind: "enum",
    regex: /^\s*(?:public|private|protected)?\s*enum\s+([A-Za-z_]\w*)\b/,
  },
];

const SOLIDITY_PATTERNS: ReadonlyArray<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: "class", regex: /^\s*(?:abstract\s+)?contract\s+([A-Za-z_]\w*)\b/ },
  { kind: "interface", regex: /^\s*interface\s+([A-Za-z_]\w*)\b/ },
  { kind: "class", regex: /^\s*library\s+([A-Za-z_]\w*)\b/ },
  { kind: "function", regex: /^\s*function\s+([A-Za-z_]\w*)\s*\(/ },
  { kind: "method", regex: /^\s*modifier\s+([A-Za-z_]\w*)\b/ },
  { kind: "type", regex: /^\s*struct\s+([A-Za-z_]\w*)\b/ },
  { kind: "enum", regex: /^\s*enum\s+([A-Za-z_]\w*)\b/ },
  { kind: "type", regex: /^\s*(?:event|error)\s+([A-Za-z_]\w*)\s*\(/ },
  { kind: "method", regex: /^\s*(constructor)\s*\(/ },
];

function patternsForLanguage(language: string) {
  switch (language.toLowerCase()) {
    case "typescript":
    case "tsx":
    case "javascript":
    case "jsx":
      return TS_JS_PATTERNS;
    case "python":
      return PYTHON_PATTERNS;
    case "go":
      return GO_PATTERNS;
    case "rust":
      return RUST_PATTERNS;
    case "java":
    case "kotlin":
      return JAVA_PATTERNS;
    case "solidity":
      return SOLIDITY_PATTERNS;
    default:
      return [];
  }
}

/**
 * Extract functions, classes, types, and exported declarations from `content`.
 * Caps output at 250 symbols so huge generated files remain responsive.
 */
export function extractOutline(
  content: string,
  language: string,
): OutlineSymbol[] {
  const patterns = patternsForLanguage(language);
  if (!content || patterns.length === 0) return [];

  const symbols: OutlineSymbol[] = [];
  const lines = content.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length > 300) continue;

    for (const pattern of patterns) {
      const match = pattern.regex.exec(line);
      if (match && match[1]) {
        symbols.push({
          name: match[1],
          kind: pattern.kind,
          line: i + 1,
        });
        break;
      }
    }

    if (symbols.length >= 250) break;
  }

  return symbols;
}
