/**
 * Code chunking utilities for RAG
 *
 * Changes from v1:
 *   - Import-block prepending: every non-import chunk gets the file's import
 *     section prepended so the LLM always knows what's available in scope.
 *   - Parent-scope annotation: a comment header shows which class/function a
 *     chunk belongs to (e.g. "// In: class AuthService > method: validate").
 *   - Multi-language boundary detection: TypeScript/JavaScript (existing),
 *     Python (def/class), Go (func/type), Rust (fn/impl/struct/enum).
 *   - Overlap increased from 50 → 100 tokens for better continuity.
 */

import { createHash } from "crypto";

export interface CodeChunk {
  content: string;
  tokenCount: number;
  startLine: number;
  endLine: number;
  type:
    | "function"
    | "class"
    | "component"
    | "interface"
    | "type"
    | "import"
    | "other";
  /** Name of the parent scope, e.g. "AuthService.validateToken" */
  scopeLabel?: string;
}

// Approximate token count (1 token ≈ 4 characters for code)
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// Detect language from file extension
export function detectLanguage(filePath: string): string | null {
  const ext = filePath.split(".").pop()?.toLowerCase();
  const languageMap: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    mts: "typescript",
    cts: "typescript",
    js: "javascript",
    jsx: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    py: "python",
    rs: "rust",
    go: "go",
    java: "java",
    kt: "kotlin",
    swift: "swift",
    cpp: "cpp",
    c: "c",
    h: "c",
    cs: "csharp",
    php: "php",
    rb: "ruby",
    scala: "scala",
    r: "r",
    m: "objective-c",
    mm: "objective-c",
    sql: "sql",
    json: "json",
    md: "markdown",
    yaml: "yaml",
    yml: "yaml",
    toml: "toml",
    sh: "bash",
    css: "css",
    scss: "scss",
    html: "html",
    vue: "vue",
    svelte: "svelte",
    prisma: "prisma",
    sol: "solidity",
  };
  return ext ? languageMap[ext] || ext : null;
}

// Compute SHA-256 hash for content
export function computeHash(content: string): string {
  return createHash("sha256").update(content).update("v1").digest("hex");
}

// ---------------------------------------------------------------------------
// Import block extraction
// ---------------------------------------------------------------------------

/**
 * Extract the import/require block at the top of a file.
 * Returns an empty string if there are no imports.
 */
function extractImportBlock(code: string, language: string | null): string {
  const lines = code.split("\n");
  const importLines: string[] = [];

  if (language === "typescript" || language === "javascript") {
    let inMultilineImport = false;
    let braceDepth = 0;

    for (const line of lines) {
      const trimmed = line.trim();

      // Skip leading module directives ("use client", "use server") and comments
      if (importLines.length === 0) {
        if (
          trimmed === "" ||
          trimmed === '"use client";' ||
          trimmed === "'use client';" ||
          trimmed === '"use client"' ||
          trimmed === "'use client'" ||
          trimmed === '"use server";' ||
          trimmed === "'use server';" ||
          trimmed === '"use server"' ||
          trimmed === "'use server'" ||
          trimmed.startsWith("//") ||
          trimmed.startsWith("/*") ||
          trimmed.startsWith("*")
        ) {
          continue;
        }
      }

      if (inMultilineImport) {
        importLines.push(line);
        for (const ch of line) {
          if (ch === "{") braceDepth++;
          else if (ch === "}") braceDepth--;
        }
        if (braceDepth <= 0 && (trimmed.includes("from ") || trimmed.endsWith(";"))) {
          inMultilineImport = false;
          braceDepth = 0;
        }
        continue;
      }

      if (
        trimmed.startsWith("import ") ||
        (trimmed.startsWith("const ") && trimmed.includes("require("))
      ) {
        importLines.push(line);
        let lineDepth = 0;
        for (const ch of line) {
          if (ch === "{") lineDepth++;
          else if (ch === "}") lineDepth--;
        }
        if (lineDepth > 0 || (trimmed.startsWith("import ") && !trimmed.includes("from ") && !trimmed.includes('import "') && !trimmed.includes("import '"))) {
          inMultilineImport = true;
          braceDepth = lineDepth;
        }
      } else if (trimmed === "" && importLines.length > 0) {
        importLines.push(line);
      } else if (importLines.length > 0) {
        break;
      }
    }
  } else if (language === "python") {
    let parenDepth = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (parenDepth > 0) {
        importLines.push(line);
        for (const ch of line) {
          if (ch === "(") parenDepth++;
          else if (ch === ")") parenDepth--;
        }
        continue;
      }
      if (trimmed.startsWith("import ") || trimmed.startsWith("from ")) {
        importLines.push(line);
        for (const ch of line) {
          if (ch === "(") parenDepth++;
          else if (ch === ")") parenDepth--;
        }
      } else if (trimmed === "" && importLines.length > 0) {
        importLines.push(line);
      } else if (importLines.length > 0) {
        break;
      }
    }
  } else if (language === "go") {
    // Go imports are inside an `import (...)` block or single-line `import "x"`
    let inImportBlock = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("import (")) {
        inImportBlock = true;
        importLines.push(line);
      } else if (inImportBlock) {
        importLines.push(line);
        if (trimmed === ")") break;
      } else if (trimmed.startsWith('import "')) {
        importLines.push(line);
      } else if (importLines.length > 0 && !trimmed.startsWith("import")) {
        break;
      }
    }
  } else if (language === "rust") {
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("use ") || trimmed.startsWith("extern crate ")) {
        importLines.push(line);
      } else if (importLines.length > 0 && trimmed !== "") {
        break;
      }
    }
  } else if (language === "solidity") {
    let inMultilineImport = false;
    let inHeaderBlockComment = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (inHeaderBlockComment) {
        if (trimmed.includes("*/")) inHeaderBlockComment = false;
        continue;
      }
      if (importLines.length === 0) {
        if (trimmed.startsWith("/*")) {
          if (!trimmed.includes("*/")) inHeaderBlockComment = true;
          continue;
        }
        if (
          trimmed === "" ||
          trimmed.startsWith("//") ||
          trimmed.startsWith("*") ||
          trimmed.startsWith("pragma ")
        ) {
          continue;
        }
      }
      if (inMultilineImport) {
        importLines.push(line);
        if (trimmed.endsWith(";")) inMultilineImport = false;
        continue;
      }
      if (trimmed.startsWith("import ")) {
        importLines.push(line);
        if (!trimmed.endsWith(";")) inMultilineImport = true;
      } else if (trimmed === "" && importLines.length > 0) {
        importLines.push(line);
      } else if (importLines.length > 0) {
        break;
      }
    }
  }

  // Strip trailing blank lines
  while (
    importLines.length > 0 &&
    importLines[importLines.length - 1].trim() === ""
  ) {
    importLines.pop();
  }

  return importLines.join("\n");
}

/**
 * Prepend the import block and an optional scope label to a chunk.
 * Skips prepending if the chunk itself IS the import block.
 */
function enrichChunk(
  chunk: CodeChunk,
  importBlock: string,
  filePath?: string,
): CodeChunk {
  if (chunk.type === "import" || !filePath) return chunk; // Don't double-prepend imports

  const parts: string[] = [];

  if (chunk.scopeLabel) {
    parts.push(`// Context: ${chunk.scopeLabel}`);
  }

  if (importBlock) {
    parts.push(`// --- imports ---\n${importBlock}\n// --- end imports ---`);
  }

  if (parts.length === 0) return chunk;

  const enriched = parts.join("\n") + "\n\n" + chunk.content;
  return {
    ...chunk,
    content: enriched,
    tokenCount: estimateTokens(enriched),
  };
}

// ---------------------------------------------------------------------------
// TypeScript / JavaScript boundary detection
// ---------------------------------------------------------------------------

interface Boundary {
  start: number;
  end: number;
  type: CodeChunk["type"];
  scopeLabel?: string;
}

function isEscaped(line: string, index: number): boolean {
  let backslashes = 0;
  for (let k = index - 1; k >= 0 && line[k] === "\\"; k--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function updateDelimiters(
  line: string,
  state: {
    braceDepth: number;
    parenDepth: number;
    bracketDepth: number;
    sawOpener: boolean;
    inBlockComment: boolean;
    inTemplate: boolean;
    templateExprBraceStack: number[];
  },
): void {
  let inSingle = false;
  let inDouble = false;

  for (let j = 0; j < line.length; j++) {
    const ch = line[j];
    const next = j + 1 < line.length ? line[j + 1] : "";

    if (state.inBlockComment) {
      if (ch === "*" && next === "/") {
        state.inBlockComment = false;
        j++;
      }
      continue;
    }

    if (inSingle) {
      if (ch === "'" && !isEscaped(line, j)) inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && !isEscaped(line, j)) inDouble = false;
      continue;
    }
    if (state.inTemplate) {
      if (ch === "`" && !isEscaped(line, j)) {
        state.inTemplate = false;
        continue;
      }
      if (ch === "$" && next === "{" && !isEscaped(line, j)) {
        // Enter `${...}` expression inside a template literal; remember the
        // outer brace depth so its matching `}` returns us to template mode.
        state.templateExprBraceStack.push(state.braceDepth);
        state.braceDepth++;
        state.sawOpener = true;
        state.inTemplate = false;
        j++;
      }
      continue;
    }

    if (ch === "/" && next === "/") break; // line comment
    if (ch === "/" && next === "*") {
      state.inBlockComment = true;
      j++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "`") {
      state.inTemplate = true;
      continue;
    }

    if (ch === "{") {
      state.braceDepth++;
      state.sawOpener = true;
    } else if (ch === "}") {
      state.braceDepth = Math.max(0, state.braceDepth - 1);
      const top = state.templateExprBraceStack[state.templateExprBraceStack.length - 1];
      if (top !== undefined && state.braceDepth === top) {
        state.templateExprBraceStack.pop();
        state.inTemplate = true;
      }
    } else if (ch === "(") {
      state.parenDepth++;
      state.sawOpener = true;
    } else if (ch === ")") {
      state.parenDepth = Math.max(0, state.parenDepth - 1);
    } else if (ch === "[") {
      state.bracketDepth++;
      state.sawOpener = true;
    } else if (ch === "]") {
      state.bracketDepth = Math.max(0, state.bracketDepth - 1);
    }
  }
}

function findTypeScriptBoundaries(code: string): Boundary[] {
  const boundaries: Boundary[] = [];
  const lines = code.split("\n");

  const patterns: Array<{
    regex: RegExp;
    type: CodeChunk["type"];
    nameGroup?: number;
  }> = [
    {
      regex: /^(export\s+)?(default\s+)?(async\s+)?function\s+(\w+)/,
      type: "function",
      nameGroup: 4,
    },
    {
      regex:
        /^(export\s+)?(async\s+)?(const|let|var)\s+(\w+)\s*=\s*(async\s*)?(\(|function\b)/,
      type: "function",
      nameGroup: 4,
    },
    {
      regex: /^(export\s+)?(default\s+)?(abstract\s+)?class\s+(\w+)/,
      type: "class",
      nameGroup: 4,
    },
    {
      regex: /^(export\s+)?interface\s+(\w+)/,
      type: "interface",
      nameGroup: 2,
    },
    { regex: /^(export\s+)?type\s+(\w+)/, type: "type", nameGroup: 2 },
    { regex: /^import\s+/, type: "import" },
    {
      regex: /^(export\s+)?(const|let|var)\s+(\w+)\s*[:=]/,
      type: "other",
      nameGroup: 3,
    },
  ];

  let currentBoundary: {
    start: number;
    type: CodeChunk["type"];
    name?: string;
  } | null = null;
  const delimState = {
    braceDepth: 0,
    parenDepth: 0,
    bracketDepth: 0,
    sawOpener: false,
    inBlockComment: false,
    inTemplate: false,
    templateExprBraceStack: [] as number[],
  };
  let lastContentLine = 0;

  const isBalanced = () =>
    delimState.braceDepth === 0 &&
    delimState.parenDepth === 0 &&
    delimState.bracketDepth === 0 &&
    !delimState.inBlockComment &&
    !delimState.inTemplate &&
    delimState.templateExprBraceStack.length === 0;

  const matchTopLevel = (line: string, trimmed: string) => {
    // Only treat unindented declarations as top-level boundaries.
    if (/^\s/.test(line)) return null;
    for (const pattern of patterns) {
      const match = trimmed.match(pattern.regex);
      if (match) {
        return {
          type: pattern.type,
          name: pattern.nameGroup ? match[pattern.nameGroup] : undefined,
        };
      }
    }
    return null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!currentBoundary) {
      if (
        !trimmed ||
        trimmed.startsWith("//") ||
        trimmed.startsWith("/*") ||
        trimmed.startsWith("*")
      ) {
        if (delimState.inBlockComment || trimmed.startsWith("/*")) {
          updateDelimiters(line, delimState);
        }
        continue;
      }

      const matched = matchTopLevel(line, trimmed);
      if (matched) {
        currentBoundary = {
          start: i,
          type: matched.type,
          name: matched.name,
        };
        delimState.braceDepth = 0;
        delimState.parenDepth = 0;
        delimState.bracketDepth = 0;
        delimState.sawOpener = false;
        delimState.templateExprBraceStack.length = 0;
        updateDelimiters(line, delimState);
        lastContentLine = i;

        // Single-line statement (e.g. `export type Foo = string;` or `import x from "y";`)
        if (isBalanced() && (trimmed.endsWith(";") || (delimState.sawOpener && (trimmed.endsWith("}") || trimmed.endsWith(")") || trimmed.endsWith("]"))))) {
          if (currentBoundary.type !== "import") {
            boundaries.push({
              start: currentBoundary.start,
              end: i,
              type: currentBoundary.type,
              scopeLabel: currentBoundary.name,
            });
            currentBoundary = null;
          }
        }
      }
      continue;
    }

    // Close an open import group before the first non-import top-level line.
    if (currentBoundary.type === "import" && isBalanced()) {
      if (!trimmed) {
        continue;
      }
      const matched = matchTopLevel(line, trimmed);
      if (matched?.type !== "import") {
        boundaries.push({
          start: currentBoundary.start,
          end: lastContentLine,
          type: "import",
        });
        currentBoundary = null;
        if (matched) {
          currentBoundary = { start: i, type: matched.type, name: matched.name };
          delimState.braceDepth = 0;
          delimState.parenDepth = 0;
          delimState.bracketDepth = 0;
          delimState.sawOpener = false;
          delimState.templateExprBraceStack.length = 0;
          updateDelimiters(line, delimState);
          lastContentLine = i;
          if (isBalanced() && (trimmed.endsWith(";") || (delimState.sawOpener && trimmed.endsWith("}")))) {
            boundaries.push({
              start: currentBoundary.start,
              end: i,
              type: currentBoundary.type,
              scopeLabel: currentBoundary.name,
            });
            currentBoundary = null;
          }
        }
        continue;
      }
    }

    if (trimmed) {
      updateDelimiters(line, delimState);
      lastContentLine = i;
    }

    if (isBalanced() && currentBoundary.type !== "import") {
      if (
        (delimState.sawOpener && (trimmed.endsWith("}") || trimmed.endsWith("};") || trimmed.endsWith(");") || trimmed.endsWith("];"))) ||
        (!trimmed && i > currentBoundary.start) ||
        i === lines.length - 1
      ) {
        boundaries.push({
          start: currentBoundary.start,
          end: lastContentLine,
          type: currentBoundary.type,
          scopeLabel: currentBoundary.name,
        });
        currentBoundary = null;
      }
    }
  }

  if (currentBoundary) {
    boundaries.push({
      start: currentBoundary.start,
      end: lastContentLine,
      type: currentBoundary.type,
      scopeLabel: currentBoundary.name,
    });
  }

  // Fill any non-whitespace gaps (directives, top-level expressions, trailing
  // exports) so no source code in the file is silently dropped from the index.
  if (boundaries.length === 0) return [];
  const covered: Boundary[] = [];
  let cursor = 0;
  for (const b of boundaries) {
    if (b.start > cursor) {
      const gap = lines.slice(cursor, b.start).join("\n");
      if (gap.trim()) {
        covered.push({ start: cursor, end: b.start - 1, type: "other" });
      }
    }
    covered.push(b);
    cursor = b.end + 1;
  }
  if (cursor < lines.length) {
    const tail = lines.slice(cursor).join("\n");
    if (tail.trim()) {
      covered.push({ start: cursor, end: lines.length - 1, type: "other" });
    }
  }

  return covered;
}

// ---------------------------------------------------------------------------
// Python boundary detection
// ---------------------------------------------------------------------------

function findPythonBoundaries(code: string): Boundary[] {
  const boundaries: Boundary[] = [];
  const lines = code.split("\n");

  // top-level def / class (no leading whitespace)
  const topLevelPattern = /^(async\s+)?def\s+(\w+)|^class\s+(\w+)/;

  let currentStart: number | null = null;
  let currentType: CodeChunk["type"] = "other";
  let currentName: string | undefined;
  let baseIndent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const match = line.match(topLevelPattern);

    if (match) {
      // Save previous boundary
      if (currentStart !== null) {
        boundaries.push({
          start: currentStart,
          end: i - 1,
          type: currentType,
          scopeLabel: currentName,
        });
      }
      currentStart = i;
      currentType = match[0].trimStart().startsWith("class")
        ? "class"
        : "function";
      currentName = match[2] ?? match[3];
      baseIndent = line.search(/\S/);
    } else if (currentStart !== null) {
      // Detect end by returning to base indentation level on a non-blank line
      const indent = line.search(/\S/);
      if (indent <= baseIndent && indent !== -1 && !match) {
        boundaries.push({
          start: currentStart,
          end: i - 1,
          type: currentType,
          scopeLabel: currentName,
        });
        currentStart = null;
      }
    }
  }

  if (currentStart !== null) {
    boundaries.push({
      start: currentStart,
      end: lines.length - 1,
      type: currentType,
      scopeLabel: currentName,
    });
  }

  return boundaries;
}

// ---------------------------------------------------------------------------
// Go boundary detection
// ---------------------------------------------------------------------------

function findGoBoundaries(code: string): Boundary[] {
  const boundaries: Boundary[] = [];
  const lines = code.split("\n");

  // top-level func (method or plain) and type declarations
  const funcPattern = /^func\s+(?:\(\w+\s+\*?\w+\)\s+)?(\w+)\s*\(/;
  const typePattern = /^type\s+(\w+)\s+(struct|interface)/;

  let currentStart: number | null = null;
  let currentType: CodeChunk["type"] = "other";
  let currentName: string | undefined;
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (currentStart === null) {
      const funcMatch = line.match(funcPattern);
      const typeMatch = line.match(typePattern);
      if (funcMatch) {
        currentStart = i;
        currentType = "function";
        currentName = funcMatch[1];
        braceDepth = 0;
      } else if (typeMatch) {
        currentStart = i;
        currentType = typeMatch[2] === "interface" ? "interface" : "class";
        currentName = typeMatch[1];
        braceDepth = 0;
      }
    }

    if (currentStart !== null) {
      for (const ch of line) {
        if (ch === "{") braceDepth++;
        else if (ch === "}") braceDepth--;
      }
      if (braceDepth === 0 && i > currentStart) {
        boundaries.push({
          start: currentStart,
          end: i,
          type: currentType,
          scopeLabel: currentName,
        });
        currentStart = null;
      }
    }
  }

  return boundaries;
}

// ---------------------------------------------------------------------------
// Rust boundary detection
// ---------------------------------------------------------------------------

function findRustBoundaries(code: string): Boundary[] {
  const boundaries: Boundary[] = [];
  const lines = code.split("\n");

  const patterns: Array<{
    regex: RegExp;
    type: CodeChunk["type"];
    nameGroup: number;
  }> = [
    {
      regex: /^(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/,
      type: "function",
      nameGroup: 1,
    },
    {
      regex: /^(?:pub\s+)?impl(?:\s+\w+)?\s+(\w+)/,
      type: "class",
      nameGroup: 1,
    },
    { regex: /^(?:pub\s+)?struct\s+(\w+)/, type: "class", nameGroup: 1 },
    { regex: /^(?:pub\s+)?enum\s+(\w+)/, type: "type", nameGroup: 1 },
  ];

  let currentStart: number | null = null;
  let currentType: CodeChunk["type"] = "other";
  let currentName: string | undefined;
  let braceDepth = 0;
  let inLineComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (currentStart === null) {
      for (const p of patterns) {
        const match = line.match(p.regex);
        if (match) {
          currentStart = i;
          currentType = p.type;
          currentName = match[p.nameGroup];
          braceDepth = 0;
          break;
        }
      }
    }

    if (currentStart !== null) {
      inLineComment = false;
      for (let j = 0; j < line.length; j++) {
        const ch = line[j];
        if (!inLineComment && ch === "/" && line[j + 1] === "/") {
          inLineComment = true;
        }
        if (!inLineComment) {
          if (ch === "{") braceDepth++;
          else if (ch === "}") braceDepth--;
        }
      }
      if (braceDepth === 0 && i > currentStart) {
        boundaries.push({
          start: currentStart,
          end: i,
          type: currentType,
          scopeLabel: currentName,
        });
        currentStart = null;
      }
    }
  }

  return boundaries;
}

// ---------------------------------------------------------------------------
// Solidity boundary detection
// ---------------------------------------------------------------------------

function findSolidityBoundaries(code: string): Boundary[] {
  const boundaries: Boundary[] = [];
  const lines = code.split("\n");

  const topLevelPatterns: Array<{
    regex: RegExp;
    type: CodeChunk["type"];
    nameGroup: number;
  }> = [
    {
      regex: /^\s*(?:abstract\s+)?contract\s+(\w+)\b/,
      type: "class",
      nameGroup: 1,
    },
    { regex: /^\s*interface\s+(\w+)\b/, type: "interface", nameGroup: 1 },
    { regex: /^\s*library\s+(\w+)\b/, type: "class", nameGroup: 1 },
    { regex: /^\s*struct\s+(\w+)\b/, type: "type", nameGroup: 1 },
    { regex: /^\s*enum\s+(\w+)\b/, type: "type", nameGroup: 1 },
    { regex: /^\s*function\s+(\w+)\s*\(/, type: "function", nameGroup: 1 },
  ];

  let currentStart: number | null = null;
  let currentType: CodeChunk["type"] = "other";
  let currentName: string | undefined;
  let braceDepth = 0;
  let sawBrace = false;
  let inBlockComment = false;
  let inString: '"' | "'" | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (currentStart === null) {
      if (inBlockComment) {
        if (trimmed.includes("*/")) inBlockComment = false;
        continue;
      }
      if (trimmed.startsWith("/*")) {
        if (!trimmed.includes("*/")) inBlockComment = true;
        continue;
      }
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*")) {
        continue;
      }
      for (const p of topLevelPatterns) {
        const match = line.match(p.regex);
        if (match) {
          currentStart = i;
          currentType = p.type;
          currentName = match[p.nameGroup];
          braceDepth = 0;
          sawBrace = false;
          break;
        }
      }
    }

    if (currentStart !== null) {
      let inLineComment = false;
      for (let j = 0; j < line.length; j++) {
        const ch = line[j];
        const next = line[j + 1];

        if (inLineComment) break;

        if (inBlockComment) {
          if (ch === "*" && next === "/") {
            inBlockComment = false;
            j++;
          }
          continue;
        }

        if (inString) {
          if (ch === "\\") {
            j++;
            continue;
          }
          if (ch === inString) {
            inString = null;
          }
          continue;
        }

        if (ch === "/" && next === "/") {
          inLineComment = true;
          continue;
        }
        if (ch === "/" && next === "*") {
          inBlockComment = true;
          j++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          inString = ch;
          continue;
        }

        if (ch === "{") {
          braceDepth++;
          sawBrace = true;
        } else if (ch === "}") {
          braceDepth = Math.max(0, braceDepth - 1);
        }
      }
      if (sawBrace && braceDepth === 0) {
        boundaries.push({
          start: currentStart,
          end: i,
          type: currentType,
          scopeLabel: currentName,
        });
        currentStart = null;
      }
    }
  }

  if (currentStart !== null) {
    boundaries.push({
      start: currentStart,
      end: lines.length - 1,
      type: currentType,
      scopeLabel: currentName,
    });
  }

  return boundaries;
}

// ---------------------------------------------------------------------------
// Simple sliding-window fallback
// ---------------------------------------------------------------------------

function simpleChunking(
  code: string,
  maxTokens: number,
  overlapTokens: number,
): CodeChunk[] {
  const lines = code.split("\n");
  const chunks: CodeChunk[] = [];
  const maxChars = maxTokens * 4;
  const overlapChars = overlapTokens * 4;

  let currentChunk: string[] = [];
  let currentStart = 0;
  let currentLength = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineLength = line.length + 1;

    if (currentLength + lineLength > maxChars && currentChunk.length > 0) {
      const content = currentChunk.join("\n");
      chunks.push({
        content,
        tokenCount: estimateTokens(content),
        startLine: currentStart,
        endLine: i - 1,
        type: "other",
      });

      const overlapLines: string[] = [];
      let overlapLength = 0;
      for (
        let j = Math.max(0, currentChunk.length - Math.ceil(overlapChars / 50));
        j < currentChunk.length;
        j++
      ) {
        const overlapLine = currentChunk[j];
        if (overlapLength + overlapLine.length < overlapChars) {
          overlapLines.push(overlapLine);
          overlapLength += overlapLine.length + 1;
        }
      }

      currentChunk = overlapLines;
      currentLength = overlapLength;
      currentStart = i - overlapLines.length;
    }

    currentChunk.push(line);
    currentLength += lineLength;
  }

  if (currentChunk.length > 0) {
    const content = currentChunk.join("\n");
    chunks.push({
      content,
      tokenCount: estimateTokens(content),
      startLine: currentStart,
      endLine: lines.length - 1,
      type: "other",
    });
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// Boundary → chunks helper
// ---------------------------------------------------------------------------

function boundariesToChunks(
  boundaries: Boundary[],
  lines: string[],
  maxTokens: number,
  overlapTokens: number,
): CodeChunk[] {
  // Coalesce consecutive small `other` boundaries (e.g. runs of single-line
  // `const`/`export const` declarations) so constant-heavy files don't shatter
  // into hundreds of micro-chunks that each repeat the full import header.
  const merged: Boundary[] = [];
  for (const boundary of boundaries) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.type === "other" &&
      boundary.type === "other" &&
      boundary.start - prev.end <= 3
    ) {
      const combinedText = lines.slice(prev.start, boundary.end + 1).join("\n");
      if (estimateTokens(combinedText) <= maxTokens) {
        prev.end = boundary.end;
        prev.scopeLabel = undefined;
        continue;
      }
    }
    merged.push({ ...boundary });
  }

  const chunks: CodeChunk[] = [];

  for (const boundary of merged) {
    const chunkLines = lines.slice(boundary.start, boundary.end + 1);
    const content = chunkLines.join("\n");
    const tokenCount = estimateTokens(content);

    if (tokenCount > maxTokens) {
      // Split oversized boundaries with sliding window, then annotate each sub-chunk
      const subChunks = simpleChunking(content, maxTokens, overlapTokens);
      for (const sub of subChunks) {
        chunks.push({
          ...sub,
          startLine: boundary.start + sub.startLine,
          endLine: boundary.start + sub.endLine,
          type: boundary.type,
          scopeLabel: boundary.scopeLabel,
        });
      }
    } else {
      chunks.push({
        content,
        tokenCount,
        startLine: boundary.start,
        endLine: boundary.end,
        type: boundary.type,
        scopeLabel: boundary.scopeLabel,
      });
    }
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// Main public API
// ---------------------------------------------------------------------------

/**
 * Chunk a source file into semantically meaningful pieces for RAG.
 *
 * For TS/JS/Python/Go/Rust: uses language-aware boundary detection.
 * For all other languages: falls back to sliding-window.
 *
 * Every non-import chunk receives:
 *   1. The file's import block prepended (so the LLM knows about dependencies)
 *   2. A scope label comment (e.g. "// Context: AuthService.validateToken")
 */
export function chunkCode(
  code: string,
  filePath: string,
  maxTokens = 400,
  overlapTokens = 100, // increased from 50
): CodeChunk[] {
  const normalized = code.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return [];

  const language = detectLanguage(filePath);
  const lines = normalized.split("\n");

  const boundaryDetectors: Record<string, (code: string) => Boundary[]> = {
    typescript: findTypeScriptBoundaries,
    javascript: findTypeScriptBoundaries,
    python: findPythonBoundaries,
    go: findGoBoundaries,
    rust: findRustBoundaries,
    solidity: findSolidityBoundaries,
  };

  const boundaries =
    language && boundaryDetectors[language]
      ? boundaryDetectors[language](normalized)
      : [];

  let rawChunks: CodeChunk[];

  if (boundaries.length > 0) {
    rawChunks = boundariesToChunks(boundaries, lines, maxTokens, overlapTokens);
  } else {
    rawChunks = simpleChunking(normalized, maxTokens, overlapTokens);
  }

  if (rawChunks.length === 0) return [];

  // Enrich chunks: prepend import block + scope label
  const importBlock = extractImportBlock(normalized, language);
  return rawChunks.map((chunk) => enrichChunk(chunk, importBlock, filePath));
}
