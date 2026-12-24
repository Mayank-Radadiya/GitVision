/**
 * Repo briefing generator (F-15).
 *
 * Synthesises a plain-language description of a repository into the structured
 * shape stored in `projects.briefing`. Runs once, as the last step of the
 * embedding pipeline, so a repo that has just been imported has something to
 * show on its Overview tab.
 *
 * Design notes
 * ────────────
 * * **Never throws.** A Gemini timeout, a quota error, a malformed response or a
 *   missing project all resolve to `null`. Ingestion must not fail because a
 *   nice-to-have summary could not be written — the Overview card renders an
 *   empty state for `null` and the rest of the product is unaffected.
 * * **Self-contained on purpose.** `context-fetcher.ts` has a near-identical
 *   `fetchProjectOverview`, but it pulls exactly three key files
 *   (README/package.json/tsconfig) and throws when the project is missing. This
 *   one sweeps the full manifest set across ecosystems so a Go or Rust repo gets
 *   a briefing informed by its actual build files, and it degrades to extension
 *   statistics alone when the repo has no manifest at all.
 */

import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import { db } from "@/db";
import { projectTables, projectFiles } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { logger } from "@/src/lib/logger";
import { PINNED_GEMINI_FLASH } from "@/src/lib/llm/config";
import { fenceContext, UNTRUSTED_DATA_DELIMITER } from "@/src/lib/llm/context-fence";
import type { RepoBriefing, RepoBriefingCitation } from "@/db/schema";

// ─── Schema ──────────────────────────────────────────────────────────────────

const citationSchema = z.object({
  label: z
    .string()
    .optional()
    .describe("Short symbol, contract, or section label when applicable."),
  path: z
    .string()
    .describe("Exact repo-relative file path from the listing above."),
  line: z
    .number()
    .int()
    .min(1)
    .nullable()
    .optional()
    .describe("1-based starting line number from the numbered excerpt, if known."),
  endLine: z
    .number()
    .int()
    .min(1)
    .nullable()
    .optional()
    .describe("Optional 1-based ending line number."),
  note: z
    .string()
    .optional()
    .describe("Brief note explaining what this location evidences."),
});

/**
 * Mirrors the `RepoBriefing` interface in `db/schema.ts`; `generateObject`
 * needs the runtime schema, the database column only needs the type.
 */
export const repoBriefingSchema = z.object({
  summary: z
    .string()
    .describe(
      "One paragraph, 2-4 sentences, plain language: what this project/contract/codebase actually does. No marketing adjectives. Never stop at 'there is no README' when source code is provided.",
    ),
  description: z
    .string()
    .describe(
      "A single short sentence naming the project and its purpose, suitable as a card subtitle.",
    ),
  purpose: z
    .string()
    .optional()
    .describe(
      "Concise statement of what problem the code solves or what the main contract/module does.",
    ),
  techStack: z
    .array(z.string())
    .describe(
      "Framework, language, runtime and library names detected in the manifests and source files (e.g. 'Solidity', 'Foundry', 'Next.js', 'Drizzle ORM'). 1-10 entries, names only.",
    ),
  keyComponents: z
    .array(
      z.object({
        name: z
          .string()
          .describe("Human-readable name of the part, contract, or module."),
        role: z
          .string()
          .describe("One sentence on what this part is responsible for."),
        paths: z
          .array(z.string())
          .describe(
            "Repo-relative file or directory paths that evidence it. Empty if unknown.",
          ),
        citations: z
          .array(citationSchema)
          .optional()
          .describe("Exact file:line citations supporting this component."),
      }),
    )
    .describe("The 1-6 load-bearing parts/contracts of the codebase, most important first."),
  architecture: z
    .string()
    .describe(
      "A short paragraph (2-6 sentences) on how the parts fit together: entry points, state/data flow, external dependencies. Say what you can actually evidence; do not speculate.",
    ),
  entryPoints: z
    .array(citationSchema)
    .optional()
    .describe("Primary entry points (contracts, main handlers, index files) with file and line."),
  citations: z
    .array(citationSchema)
    .optional()
    .describe("Key file:line citations backing claims in summary and architecture."),
});

/**
 * Generation settings. Reuse the pinned flash model every other LLM call in the
 * codebase uses, at a cheaper/dumber budget than `chat` (this runs unattended on
 * every import) but a larger output cap than `queryRewrite` because the whole
 * briefing has to fit in one response.
 */
const GENERATION_SETTINGS = {
  maxRetries: 2,
  maxOutputTokens: 2000,
  timeout: { totalMs: 30_000, stepMs: 15_000 },
} as const;

/** Per-file body cap inside the prompt. Generous enough for a README or contract. */
const MAX_FILE_CHARS = 4000;
/** Hard ceiling on the assembled prompt, so a repo of 500 files cannot blow the window. */
const MAX_PROMPT_CHARS = 28_000;
/** Key files kept before truncation kicks in; overflow still contributes extension stats. */
const MAX_KEY_FILES = 12;

/**
 * Files worth reading in full when present, most informative first. Covers the
 * common ecosystems (including Solidity / Foundry / Hardhat) so the briefing is
 * grounded in build definitions and contracts rather than file extensions alone.
 */
const KEY_FILE_PATTERNS = [
  "readme.md",
  "readme",
  "package.json",
  "foundry.toml",
  "hardhat.config.ts",
  "hardhat.config.js",
  "hardhat.config.cjs",
  "hardhat.config.mjs",
  "truffle-config.js",
  "remappings.txt",
  "cargo.toml",
  "go.mod",
  "pyproject.toml",
  "requirements.txt",
  "gemfile",
  "composer.json",
  "pom.xml",
  "build.gradle",
  "tsconfig.json",
  "docker-compose.yml",
  "dockerfile",
] as const;

const SOURCE_EXTENSIONS = new Set([
  "sol",
  "vy",
  "cairo",
  "move",
  "ts",
  "tsx",
  "mts",
  "js",
  "jsx",
  "mjs",
  "py",
  "rs",
  "go",
  "java",
  "kt",
  "swift",
  "cs",
  "rb",
  "php",
  "c",
  "cpp",
  "h",
  "hpp",
  "ex",
  "exs",
  "scala",
  "dart",
]);

const SKIP_SOURCE_FALLBACK =
  /(?:^|\/)(?:test|tests|__tests__|spec|specs|mocks?|fixtures?|examples?|migrations?|node_modules|dist|build|\.next|out|coverage)\/|\.(?:test|spec|d)\.[a-z]+$|\.min\.(?:js|css)$/i;

// ─── Context gathering ──────────────────────────────────────────────────────

/** Extension → language, for repos whose manifest we could not read. */
const EXTENSION_LANGUAGES: Record<string, string> = {
  sol: "Solidity",
  vy: "Vyper",
  cairo: "Cairo",
  move: "Move",
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  py: "Python",
  rs: "Rust",
  go: "Go",
  rb: "Ruby",
  java: "Java",
  kt: "Kotlin",
  swift: "Swift",
  cs: "C#",
  php: "PHP",
  c: "C",
  h: "C",
  cc: "C++",
  cpp: "C++",
  hpp: "C++",
  vue: "Vue",
  svelte: "Svelte",
  sql: "SQL",
  sh: "Shell",
  ex: "Elixir",
  exs: "Elixir",
  scala: "Scala",
  dart: "Dart",
};

interface BriefingFileSnippet {
  path: string;
  content: string;
  lineCount: number;
  kind: "manifest" | "source";
}

interface BriefingContext {
  /** Repo name, for the prompt's subject line. */
  projectName: string;
  /** Top file extensions, `[{ ext, count }]` descending. */
  topExtensions: { ext: string; count: number }[];
  totalFiles: number;
  /** Contents of selected manifests & source files, truncated with line numbers. */
  keyFiles: BriefingFileSnippet[];
  /** Notable top-level paths, for orientation. */
  topLevelPaths: string[];
  /** All known paths in the project for citation verification. */
  knownPaths: Set<string>;
  /** Exact shown line counts of the fetched files (post-truncation) for citation clamping. */
  lineCounts: Map<string, number>;
}

function getBaseName(filePath: string): string {
  return (filePath.split("/").pop() ?? filePath).toLowerCase();
}

function getExtension(filePath: string): string {
  const base = getBaseName(filePath);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1) : "";
}

function manifestPriority(filePath: string): number {
  const base = getBaseName(filePath);
  const idx = KEY_FILE_PATTERNS.findIndex(
    (p) => base === p || base.startsWith(`${p}.`),
  );
  if (idx !== -1) return idx;
  const lower = filePath.toLowerCase();
  const subIdx = KEY_FILE_PATTERNS.findIndex((p) => lower.endsWith(`/${p}`));
  return subIdx !== -1 ? subIdx + KEY_FILE_PATTERNS.length : -1;
}

function sourcePriority(filePath: string): number {
  const ext = getExtension(filePath);
  const depth = filePath.split("/").length - 1;
  const lower = filePath.toLowerCase();
  let score = 0;

  if (ext === "sol" || ext === "vy" || ext === "cairo" || ext === "move") {
    score += 50;
  }
  if (/(?:^|\/)(?:contracts?|src|app|lib|core|cmd)\//.test(lower)) {
    score += 20;
  }
  const base = getBaseName(filePath);
  if (/^(?:index|main|app|server|mod|lib)\./.test(base)) {
    score += 15;
  }
  // Prefer shallower files; subtract depth penalty.
  score -= depth * 4;
  return score;
}

/**
 * Selects ordered target paths from metadata ONLY (never scans full `code` column).
 * Always includes manifests/configs (including Foundry/Hardhat) AND falls back
 * to representative source files (including `.sol`) so repos without a README
 * still produce an accurate explanation of what the code/contract actually does.
 */
export function selectBriefingTargetPaths(names: readonly string[]): {
  manifestPaths: string[];
  sourcePaths: string[];
} {
  const sortedManifests = names
    .map((name) => ({ name, rank: manifestPriority(name), depth: name.split("/").length }))
    .filter((entry) => entry.rank >= 0)
    .sort(
      (a, b) =>
        a.depth - b.depth ||
        a.rank - b.rank ||
        a.name.localeCompare(b.name),
    )
    .map((entry) => entry.name);

  // Also grab key source files even when manifests exist — especially when
  // there is no README or when the repo is small / contract-only.
  const hasReadme = names.some((n) => getBaseName(n).startsWith("readme"));
  const manifestPaths = sortedManifests.slice(
    0,
    hasReadme ? Math.min(6, MAX_KEY_FILES) : Math.min(4, MAX_KEY_FILES),
  );
  const manifestSet = new Set(manifestPaths);
  const remainingSlots = Math.max(0, MAX_KEY_FILES - manifestPaths.length);

  const sourceCandidates = names
    .filter((name) => {
      if (manifestSet.has(name)) return false;
      const ext = getExtension(name);
      if (!SOURCE_EXTENSIONS.has(ext)) return false;
      if (SKIP_SOURCE_FALLBACK.test(name)) return false;
      return true;
    })
    .map((name) => ({ name, score: sourcePriority(name) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, remainingSlots)
    .map((entry) => entry.name);

  // If every file was filtered out (e.g. a 1-file repo inside `tests/`),
  // fall back to the first available source/non-empty filename so we never
  // return empty snippets for a repo that actually has files.
  const sourcePaths =
    sourceCandidates.length > 0 || manifestPaths.length > 0
      ? sourceCandidates
      : [...names].sort((a, b) => a.localeCompare(b)).slice(0, remainingSlots);

  return { manifestPaths, sourcePaths };
}

function addLineNumbers(content: string): string {
  return content
    .split("\n")
    .map((line, idx) => `${idx + 1}: ${line}`)
    .join("\n");
}

/**
 * Everything the generator needs, gathered defensively using metadata-first
 * targeted file loading (no unordered `.limit(200)` full-code scan).
 */
async function collectContext(projectId: string): Promise<BriefingContext | null> {
  const project = await db.query.projectTables.findFirst({
    where: eq(projectTables.id, projectId),
    columns: { projectName: true },
  });

  if (!project) {
    logger.error(`[Briefing] No project row for ${projectId}; skipping briefing`);
    return null;
  }

  // Metadata-only listing (no code bodies).
  const allFiles = await db
    .select({ fileName: projectFiles.fileName })
    .from(projectFiles)
    .where(eq(projectFiles.projectId, projectId));

  const names = allFiles.map((f) => f.fileName);
  const knownPaths = new Set(names);
  const counts = new Map<string, number>();
  for (const name of names) {
    const ext = getExtension(name);
    if (!ext || ext.length > 12) continue;
    counts.set(ext, (counts.get(ext) ?? 0) + 1);
  }
  const topExtensions = [...counts.entries()]
    .map(([ext, count]) => ({ ext, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const topLevelPaths = [
    ...new Set(names.map((n) => n.split("/")[0]).filter(Boolean)),
  ].slice(0, 40);

  const { manifestPaths, sourcePaths } = selectBriefingTargetPaths(names);
  const manifestSet = new Set(manifestPaths);
  const targetPaths = [...manifestPaths, ...sourcePaths];

  const keyFiles: BriefingFileSnippet[] = [];
  const lineCounts = new Map<string, number>();

  if (targetPaths.length > 0) {
    const rows = await db
      .select({ fileName: projectFiles.fileName, code: projectFiles.code })
      .from(projectFiles)
      .where(
        and(
          eq(projectFiles.projectId, projectId),
          inArray(projectFiles.fileName, targetPaths),
        ),
      );

    const byPath = new Map(rows.map((row) => [row.fileName, row.code]));
    for (const path of targetPaths) {
      const code = byPath.get(path);
      if (code === undefined) continue;
      const truncated = code.slice(0, MAX_FILE_CHARS);
      const lineCount = code === "" ? 0 : code.split("\n").length;
      const shownLines = truncated === "" ? 0 : truncated.split("\n").length;
      lineCounts.set(path, shownLines);
      keyFiles.push({
        path,
        content: truncated,
        lineCount,
        kind: manifestSet.has(path) ? "manifest" : "source",
      });
    }
  }

  return {
    projectName: project.projectName,
    topExtensions,
    totalFiles: names.length,
    keyFiles,
    topLevelPaths,
    knownPaths,
    lineCounts,
  };
}

// ─── Citation sanitization ───────────────────────────────────────────────────

function sanitizeCitation(
  raw: RepoBriefingCitation,
  knownPaths: Set<string>,
  lineCounts: Map<string, number>,
): RepoBriefingCitation | null {
  const normalizedPath = raw.path.replace(/^\/+/, "").trim();
  if (!normalizedPath || !knownPaths.has(normalizedPath)) return null;

  const maxLine = lineCounts.get(normalizedPath);
  let line =
    typeof raw.line === "number" && Number.isInteger(raw.line) && raw.line >= 1
      ? raw.line
      : null;
  let endLine =
    typeof raw.endLine === "number" &&
    Number.isInteger(raw.endLine) &&
    raw.endLine >= 1
      ? raw.endLine
      : null;

  // Never trust line numbers for files whose excerpts were not shown (or empty files).
  if (maxLine === undefined || maxLine === 0) {
    line = null;
    endLine = null;
  } else {
    if (line !== null && line > maxLine) {
      line = maxLine;
    }
    if (line === null) {
      endLine = null;
    } else if (endLine !== null) {
      if (endLine > maxLine) {
        endLine = maxLine;
      }
      if (endLine < line) {
        endLine = line;
      }
    }
  }

  return {
    ...(raw.label ? { label: raw.label } : {}),
    path: normalizedPath,
    line,
    ...(endLine !== null ? { endLine } : {}),
    ...(raw.note ? { note: raw.note } : {}),
  };
}

function sanitizeBriefing(
  raw: RepoBriefing,
  knownPaths: Set<string>,
  lineCounts: Map<string, number>,
): RepoBriefing {
  const filterCitations = (list?: RepoBriefingCitation[]) =>
    list
      ?.map((c) => sanitizeCitation(c, knownPaths, lineCounts))
      .filter((c): c is RepoBriefingCitation => c !== null);

  return {
    summary: raw.summary,
    description: raw.description,
    ...(raw.purpose ? { purpose: raw.purpose } : {}),
    techStack: raw.techStack,
    keyComponents: raw.keyComponents.map((comp) => {
      const paths = comp.paths
        .map((p) => p.replace(/^\/+/, "").trim())
        .filter((p) => {
          if (!p) return false;
          if (knownPaths.has(p)) return true;
          const prefix = p.endsWith("/") ? p : `${p}/`;
          for (const known of knownPaths) {
            if (known.startsWith(prefix)) return true;
          }
          return false;
        });
      const citations = filterCitations(comp.citations);
      return {
        name: comp.name,
        role: comp.role,
        paths,
        ...(citations && citations.length > 0 ? { citations } : {}),
      };
    }),
    architecture: raw.architecture,
    ...(raw.entryPoints
      ? { entryPoints: filterCitations(raw.entryPoints) }
      : {}),
    ...(raw.citations ? { citations: filterCitations(raw.citations) } : {}),
  };
}

// ─── Prompt ──────────────────────────────────────────────────────────────────

function buildPrompt(ctx: BriefingContext): string {
  const languageGuess = ctx.topExtensions
    .map(({ ext }) => EXTENSION_LANGUAGES[ext] ?? ext.toUpperCase())
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(", ");

  const untrustedParts = [
    `REPOSITORY: ${ctx.projectName}`,
    `FILE COUNT: ${ctx.totalFiles}`,
    `TOP-LEVEL PATHS: ${ctx.topLevelPaths.join(", ") || "(none recorded)"}`,
    `MOST COMMON FILE TYPES: ${ctx.topExtensions.map((e) => `${e.ext} (${e.count})`).join(", ") || "(none)"}`,
    languageGuess ? `LIKELY LANGUAGE(S): ${languageGuess}` : ``,
    ``,
  ];

  if (ctx.keyFiles.length > 0) {
    untrustedParts.push(`NUMBERED FILE EXCERPTS (manifest/config + representative source):`);
    let promptChars = untrustedParts.join("\n").length;
    let truncatedCount = 0;
    const shownCounts = new Map<string, number>();

    for (const file of ctx.keyFiles) {
      const header = `\n--- ${file.path} (${file.kind}, ${file.lineCount} lines) ---\n`;
      const remaining = MAX_PROMPT_CHARS - promptChars - header.length;
      if (remaining <= 0) {
        truncatedCount++;
        continue;
      }

      let body = addLineNumbers(file.content);
      let shownLines = file.content === "" ? 0 : file.content.split("\n").length;

      if (body.length > remaining) {
        const cut = body.slice(0, remaining);
        const lastNewline = cut.lastIndexOf("\n");
        body = lastNewline >= 0 ? cut.slice(0, lastNewline) : cut;
        shownLines = body === "" ? 0 : body.split("\n").length;
        truncatedCount++;
      }

      if (shownLines === 0 && file.content !== "") continue;

      untrustedParts.push(`${header}${body}`);
      promptChars += header.length + body.length + 1;
      shownCounts.set(file.path, shownLines);
    }

    if (truncatedCount > 0) {
      untrustedParts.push(
        `\n[truncated: ${truncatedCount} file excerpt(s) partially or fully omitted to stay within context budget]`,
      );
    }
    // Reflect only the excerpts/lines that actually survived prompt budgeting.
    ctx.lineCounts.clear();
    for (const [k, v] of shownCounts) {
      ctx.lineCounts.set(k, v);
    }
  } else {
    untrustedParts.push(
      `FILE EXCERPTS: none readable. Base observations strictly on the file listing and file types above.`,
    );
  }

  const untrustedBody = untrustedParts.join("\n");

  return [
    `Summarise this software repository for a developer landing on its Overview page.`,
    ``,
    fenceContext(untrustedBody),
    UNTRUSTED_DATA_DELIMITER,
    ``,
    `Guidelines:`,
    `- Ground every claim in the evidence inside the fenced block above. If there is no README, read the source files/contracts directly and explain what they actually implement (state variables, functions, entry points, logic, dependencies). Do NOT just say "there is no README".`,
    `- No superlatives or marketing fluff. Be concrete and precise.`,
    `- Every \`path\` in \`paths\`, \`entryPoints\`, and \`citations\` must exactly match a path present in the fenced block above.`,
    `- Use the 1-based line numbers from the numbered excerpts for \`line\` / \`endLine\` citations.`,
    `- If the evidence is too thin for a confident architecture claim, state clearly what is observable and do not invent behavior.`,
  ].join("\n");
}

// ─── Entry point ─────────────────────────────────────────────────────────────

/**
 * Generate and return a briefing for `projectId`, or `null` for any reason
 * there isn't one. The caller persists it; this function never writes to the
 * database itself, so the Inngest step owns the write and stays idempotent.
 */
export async function generateRepoBriefing(
  projectId: string,
): Promise<RepoBriefing | null> {
  try {
    if (!process.env.GEMINI_API_KEY) {
      // Matches `src/lib/gemini.ts`, which throws at import time. Here we skip
      // instead: a missing key in one environment must not take out ingestion.
      logger.error("[Briefing] GEMINI_API_KEY is missing; skipping briefing");
      return null;
    }

    const ctx = await collectContext(projectId);

    // A project with no indexed files has nothing to describe. Returning null
    // lets the card say "not generated" rather than showing an LLM's guess at
    // an empty repo.
    if (!ctx || ctx.totalFiles === 0) {
      logger.warn(`[Briefing] No files to summarise for ${projectId}; skipping`);
      return null;
    }

    const google = createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY });
    const { object } = await generateObject({
      model: google(PINNED_GEMINI_FLASH),
      schema: repoBriefingSchema,
      ...GENERATION_SETTINGS,
      prompt: buildPrompt(ctx),
    });

    return sanitizeBriefing(object as RepoBriefing, ctx.knownPaths, ctx.lineCounts);
  } catch (error: unknown) {
    // Deliberately swallowed. Ingestion continues; the card shows its empty
    // state. Matches the "must not fail the whole ingestion" rule in the task.
    const err = error as { status?: number; message?: string };
    if (err?.status === 429) logger.error("[Briefing] Gemini quota exceeded");
    else if (err?.status === 404) logger.error("[Briefing] Gemini model not found");
    else logger.error(`[Briefing] Generation failed for ${projectId}`, error);
    return null;
  }
}