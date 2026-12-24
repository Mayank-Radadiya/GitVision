/**
 * On-demand repository potential-risks analyzer.
 *
 * Reviews targeted source files (contracts, auth, API routes, DB writes,
 * entry points) with line numbers inside a randomised `fenceContext` boundary.
 * Returns structured AI-generated suggestions with verified `file` and `line`
 * citations. Throws on LLM failure so the caller can refund the user's credit.
 */

import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  projectFiles,
  projectTables,
  type RepoRiskItem,
  type RepoRiskReport,
} from "@/db/schema";
import { PINNED_GEMINI_FLASH } from "@/src/lib/llm/config";
import {
  fenceContext,
  UNTRUSTED_DATA_DELIMITER,
} from "@/src/lib/llm/context-fence";
import { logger } from "@/src/lib/logger";

const MAX_RISK_FILES = 12;
const MAX_FILE_CHARS = 6_000;
const MAX_PROMPT_CHARS = 36_000;

const RISK_GENERATION_SETTINGS = {
  maxRetries: 2,
  maxOutputTokens: 2500,
  timeout: { totalMs: 45_000, stepMs: 20_000 },
} as const;

const riskReportResponseSchema = z.object({
  summary: z
    .string()
    .describe(
      "2-3 concise sentences summarizing the main potential risks observed in the analyzed files, noting clearly if no concrete issues were spotted in the sample.",
    ),
  risks: z
    .array(
      z.object({
        title: z.string().describe("Short title naming the potential risk."),
        severity: z
          .enum(["high", "medium", "low"])
          .describe("Estimated severity based strictly on observable code."),
        description: z
          .string()
          .describe("What the code does and why it could be risky."),
        file: z
          .string()
          .describe("Exact repo-relative path from the analyzed file listing."),
        line: z
          .number()
          .int()
          .min(1)
          .nullable()
          .describe("1-based starting line number from the numbered excerpt."),
        endLine: z
          .number()
          .int()
          .min(1)
          .nullable()
          .optional()
          .describe("Optional 1-based ending line number."),
        recommendation: z
          .string()
          .optional()
          .describe("Concrete, actionable suggestion to mitigate or verify."),
      }),
    )
    .max(12)
    .describe("Up to 12 concrete, evidence-backed potential risks. Return [] if none are evidenced."),
});

const CODE_EXTENSIONS = new Set([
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
  "cjs",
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
  "sql",
]);

const SKIP_RISK_FILES =
  /(?:^|\/)(?:node_modules|dist|build|\.next|out|coverage|__snapshots__|fixtures?|mocks?)\/|\.min\.(?:js|css)$|\.d\.ts$|\.lock$/i;

const HIGH_SIGNAL_PATH =
  /(?:contract|vault|token|treasury|escrow|auth|login|session|permission|guard|middleware|admin|owner|wallet|pay|billing|credit|webhook|api\/|route\.|server\/|router|query|sql|db|crypto|sign)/i;

const TEST_PATH =
  /(?:^|\/)(?:test|tests|__tests__|spec|specs)\/|\.(?:test|spec)\.[a-z]+$/i;

function extensionOf(filePath: string): string {
  const base = filePath.split("/").pop() ?? filePath;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function scoreRiskTarget(filePath: string): number {
  const ext = extensionOf(filePath);
  const depth = filePath.split("/").length - 1;
  let score = 0;

  if (ext === "sol" || ext === "vy" || ext === "cairo" || ext === "move") {
    score += 60;
  }
  if (HIGH_SIGNAL_PATH.test(filePath)) {
    score += 35;
  }
  if (TEST_PATH.test(filePath)) {
    score -= 40;
  }
  score -= depth * 2;
  return score;
}

/** Deterministic target selection from file metadata only. */
export function selectRiskTargetPaths(names: readonly string[]): string[] {
  const candidates = names.filter(
    (name) => CODE_EXTENSIONS.has(extensionOf(name)) && !SKIP_RISK_FILES.test(name),
  );
  const pool = candidates.length > 0 ? candidates : [...names];

  return pool
    .map((name) => ({ name, score: scoreRiskTarget(name) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, MAX_RISK_FILES)
    .map((entry) => entry.name);
}

function addLineNumbers(content: string): string {
  return content
    .split("\n")
    .map((line, idx) => `${idx + 1}: ${line}`)
    .join("\n");
}

/** Thrown when a project has no synced files to analyze so callers do not charge credits. */
export class NoFilesToAnalyzeError extends Error {
  constructor(message = "No synced source files are available to analyze.") {
    super(message);
    this.name = "NoFilesToAnalyzeError";
  }
}

function sanitizeRiskItems(
  rawRisks: RepoRiskItem[],
  shownLineCounts: Map<string, number>,
): RepoRiskItem[] {
  const out: RepoRiskItem[] = [];
  for (const risk of rawRisks) {
    const file = risk.file.replace(/^\/+/, "").trim();
    // Reject findings on files that were never shown to the model in this prompt.
    if (!file || !shownLineCounts.has(file)) continue;

    const maxLine = shownLineCounts.get(file)!;
    let line =
      typeof risk.line === "number" && Number.isInteger(risk.line) && risk.line >= 1
        ? risk.line
        : null;
    let endLine =
      typeof risk.endLine === "number" &&
      Number.isInteger(risk.endLine) &&
      risk.endLine >= 1
        ? risk.endLine
        : null;

    if (maxLine === 0) {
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

    out.push({
      title: risk.title,
      severity: risk.severity,
      description: risk.description,
      file,
      line,
      ...(endLine !== null ? { endLine } : {}),
      ...(risk.recommendation ? { recommendation: risk.recommendation } : {}),
    });
  }
  return out;
}

/**
 * Runs an AI-assisted potential-risks review over targeted repository files.
 * Throws when the model call fails, no files are synced, or configuration is
 * missing so callers can refund credits reliably.
 */
export async function analyzeRepoRisks(
  projectId: string,
  commitSha: string | null,
): Promise<RepoRiskReport> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing");
  }

  const [project] = await db
    .select({ projectName: projectTables.projectName })
    .from(projectTables)
    .where(eq(projectTables.id, projectId))
    .limit(1);

  if (!project) {
    throw new Error(`Project ${projectId} not found`);
  }

  const fileNames = await db
    .select({ fileName: projectFiles.fileName })
    .from(projectFiles)
    .where(eq(projectFiles.projectId, projectId));

  const names = fileNames.map((f) => f.fileName);
  if (names.length === 0) {
    throw new NoFilesToAnalyzeError();
  }

  const targetPaths = selectRiskTargetPaths(names);
  const rows = await db
    .select({ fileName: projectFiles.fileName, code: projectFiles.code })
    .from(projectFiles)
    .where(
      and(
        eq(projectFiles.projectId, projectId),
        inArray(projectFiles.fileName, targetPaths),
      ),
    );

  const byPath = new Map(rows.map((r) => [r.fileName, r.code]));
  const shownLineCounts = new Map<string, number>();
  const excerptBlocks: string[] = [
    `REPOSITORY: ${project.projectName}`,
    `TOTAL FILES IN REPO: ${names.length}`,
    `ANALYZED FILES (${targetPaths.length}): ${targetPaths.join(", ")}`,
    ``,
  ];

  let promptChars = excerptBlocks.join("\n").length;
  let truncatedCount = 0;

  for (const path of targetPaths) {
    const code = byPath.get(path);
    if (code === undefined) continue;
    const totalLines = code === "" ? 0 : code.split("\n").length;
    const sliced = code.slice(0, MAX_FILE_CHARS);
    const header = `\n--- ${path} (${totalLines} lines) ---\n`;
    const remaining = MAX_PROMPT_CHARS - promptChars - header.length;
    if (remaining <= 0) {
      truncatedCount++;
      continue;
    }

    const numbered = addLineNumbers(sliced);
    let body = numbered;
    let shownLines = sliced === "" ? 0 : sliced.split("\n").length;

    if (body.length > remaining) {
      const cut = body.slice(0, remaining);
      const lastNewline = cut.lastIndexOf("\n");
      body = lastNewline >= 0 ? cut.slice(0, lastNewline) : cut;
      shownLines = body === "" ? 0 : body.split("\n").length;
      truncatedCount++;
    }

    if (shownLines === 0 && code !== "") continue;

    excerptBlocks.push(`${header}${body}`);
    promptChars += header.length + body.length + 1;
    shownLineCounts.set(path, shownLines);
  }

  if (truncatedCount > 0) {
    excerptBlocks.push(
      `\n[truncated: ${truncatedCount} file excerpt(s) partially or fully omitted to stay within context budget]`,
    );
  }

  const untrustedBody = excerptBlocks.join("\n");

  const google = createGoogleGenerativeAI({ apiKey });
  const { object } = await generateObject({
    model: google(PINNED_GEMINI_FLASH),
    schema: riskReportResponseSchema,
    ...RISK_GENERATION_SETTINGS,
    prompt: [
      `Perform a focused code-review risk analysis for a developer. Report ONLY concrete, observable potential risks (security, access control, reentrancy, integer/state edge cases, injection, missing validation, race conditions, error handling, resource exhaustion, etc.).`,
      ``,
      fenceContext(untrustedBody),
      UNTRUSTED_DATA_DELIMITER,
      ``,
      `Rules:`,
      `- Every finding MUST reference an exact \`file\` path and 1-based \`line\` number visible in the fenced excerpts above.`,
      `- Do NOT fabricate vulnerabilities or speculative filler. If the analyzed files look clean, return an empty \`risks\` array and explain what was reviewed.`,
      `- These are AI-generated suggestions for human verification, not a formal security audit.`,
    ].join("\n"),
  });

  const risks = sanitizeRiskItems(object.risks, shownLineCounts);

  logger.info(`[RiskAnalyzer] Analyzed ${shownLineCounts.size} files for ${projectId}: ${risks.length} risk(s)`);

  return {
    summary: object.summary,
    commitSha,
    generatedAt: new Date().toISOString(),
    aiGenerated: true,
    risks,
  };
}
