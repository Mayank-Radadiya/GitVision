/**
 * Context Fetcher - Retrieves appropriate code context based on query intent
 */

import { db } from "@/db";
import { projectTables, projectFiles } from "@/db/schema";
import { eq, ilike, or, and, sql, asc } from "drizzle-orm";
import type { ClassifiedQuery } from "./query-classifier";
import { estimateTokens, fitToBudget } from "@/src/lib/llm/budget";
import { logger } from "@/src/lib/logger";

/** Escape SQL LIKE metacharacters so user-provided filenames match literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export interface FileContent {
  path: string;
  content: string;
  summary?: string;
}

export interface CodeContext {
  type: "file" | "folder" | "dependency" | "overview";
  files: FileContent[];
  metadata: {
    totalFiles: number;
    folders?: string[];
    dependencies?: Record<string, unknown>;
    stats?: {
      stars?: number;
      forks?: number;
      commits?: number;
      contributors?: number;
      fileTypes?: Record<string, number>;
    };
  };
}

/**
 * Main function to fetch context based on classified query
 */
export async function fetchContext(
  projectId: string,
  classifiedQuery: ClassifiedQuery,
): Promise<CodeContext> {
  switch (classifiedQuery.intent) {
    case "file-specific":
      return await fetchFileContext(projectId, classifiedQuery.targets);

    case "folder-based":
      return await fetchFolderContext(projectId, classifiedQuery.targets);

    case "dependency-analysis":
      return await fetchDependencyContext(projectId);

    case "project-overview":
      return await fetchProjectOverview(projectId);

    case "general-question":
    default:
      // Will be handled by vector search in RAG API
      return {
        type: "file",
        files: [],
        metadata: { totalFiles: 0 },
      };
  }
}

/**
 * Fetch specific files by name
 */
async function fetchFileContext(
  projectId: string,
  fileNames: string[],
): Promise<CodeContext> {
  if (fileNames.length === 0) {
    return { type: "file", files: [], metadata: { totalFiles: 0 } };
  }

  // One query for every target. A per-target query gave each of N targets its
  // own 5-file budget, so asking about 4 filenames pulled 20 files into the
  // prompt. `limit` is the whole answer's budget, not a per-target allowance.
  const rankClauses = fileNames.flatMap((fileName) => {
    const safe = escapeLike(fileName);
    return [
      sql`WHEN lower(${projectFiles.fileName}) = lower(${fileName}) THEN 0`,
      sql`WHEN lower(${projectFiles.fileName}) LIKE lower(${`%/${safe}`}) ESCAPE '\\' THEN 1`,
    ];
  });
  const matchRank = sql<number>`CASE ${sql.join(rankClauses, sql` `)} ELSE 2 END`;

  const results = await db
    .select({
      fileName: projectFiles.fileName,
      code: projectFiles.code,
    })
    .from(projectFiles)
    .where(
      and(
        eq(projectFiles.projectId, projectId),
        or(
          ...fileNames.map((fileName) => {
            const safe = escapeLike(fileName);
            return or(
              ilike(projectFiles.fileName, safe),
              sql`${projectFiles.fileName} ILIKE ${`%/${safe}`} ESCAPE '\\'`,
              sql`${projectFiles.fileName} ILIKE ${`%${safe}%`} ESCAPE '\\'`,
            );
          }),
        ),
      ),
    )
    .orderBy(asc(matchRank), asc(sql<number>`length(${projectFiles.fileName})`))
    .limit(5);

  const files: FileContent[] = results.map((r) => ({
    path: r.fileName,
    content: r.code,
  }));

  return {
    type: "file",
    files,
    metadata: {
      totalFiles: files.length,
    },
  };
}

/**
 * Fetch files from specific folders using path-segment boundaries so e.g.
 * `"ui"` matches `src/ui/button.tsx` and never `src/build/output.ts`.
 */
async function fetchFolderContext(
  projectId: string,
  folderPatterns: string[],
): Promise<CodeContext> {
  if (folderPatterns.length === 0) {
    return { type: "folder", files: [], metadata: { totalFiles: 0, folders: [] } };
  }

  const folders = new Set<string>();

  const conditions = folderPatterns.flatMap((pattern) => {
    const safe = escapeLike(pattern.replace(/^\/+|\/+$/g, ""));
    return [
      sql`${projectFiles.fileName} ILIKE ${`${safe}/%`} ESCAPE '\\'`,
      sql`${projectFiles.fileName} ILIKE ${`%/${safe}/%`} ESCAPE '\\'`,
    ];
  });

  const results = await db
    .select({
      fileName: projectFiles.fileName,
      code: projectFiles.code,
    })
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, projectId), or(...conditions)))
    .orderBy(asc(sql<number>`length(${projectFiles.code})`))
    .limit(15); // Limit to avoid token overflow

  // Extract unique folders
  results.forEach((r) => {
    const parts = r.fileName.split("/");
    if (parts.length > 1) {
      folders.add(parts[0]);
    }
  });

  return {
    type: "folder",
    files: results.map((r) => ({
      path: r.fileName,
      content: r.code,
    })),
    metadata: {
      totalFiles: results.length,
      folders: Array.from(folders),
    },
  };
}

/**
 * Fetch and analyze dependencies directly from the indexed `project_files`
 * table (root manifest wins in monorepos). Avoids external GitHub API calls
 * that fail on rate limits or diverge from the indexed snapshot.
 */
async function fetchDependencyContext(projectId: string): Promise<CodeContext> {
  const [pkg] = await db
    .select({
      fileName: projectFiles.fileName,
      code: projectFiles.code,
    })
    .from(projectFiles)
    .where(
      and(
        eq(projectFiles.projectId, projectId),
        or(
          eq(projectFiles.fileName, "package.json"),
          ilike(projectFiles.fileName, "%/package.json"),
        ),
      ),
    )
    .orderBy(asc(sql<number>`length(${projectFiles.fileName})`))
    .limit(1);

  if (pkg) {
    try {
      const packageJson = JSON.parse(pkg.code) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const dependencies = {
        ...packageJson.dependencies,
        ...packageJson.devDependencies,
      };
      const categorized = categorizeDependencies(dependencies);

      return {
        type: "dependency",
        files: [
          {
            path: pkg.fileName,
            content: JSON.stringify(categorized, null, 2),
          },
        ],
        metadata: {
          totalFiles: 1,
          dependencies: categorized,
        },
      };
    } catch (error) {
      logger.warn("[RAG] Failed to parse indexed package.json", { error, projectId });
    }
  }

  // Ecosystem fallbacks for non-JS repositories
  const [manifest] = await db
    .select({
      fileName: projectFiles.fileName,
      code: projectFiles.code,
    })
    .from(projectFiles)
    .where(
      and(
        eq(projectFiles.projectId, projectId),
        or(
          eq(projectFiles.fileName, "pyproject.toml"),
          eq(projectFiles.fileName, "go.mod"),
          eq(projectFiles.fileName, "Cargo.toml"),
          eq(projectFiles.fileName, "requirements.txt"),
          ilike(projectFiles.fileName, "%/pyproject.toml"),
          ilike(projectFiles.fileName, "%/go.mod"),
          ilike(projectFiles.fileName, "%/Cargo.toml"),
        ),
      ),
    )
    .orderBy(asc(sql<number>`length(${projectFiles.fileName})`))
    .limit(1);

  if (manifest) {
    return {
      type: "dependency",
      files: [{ path: manifest.fileName, content: manifest.code.slice(0, 8000) }],
      metadata: {
        totalFiles: 1,
      },
    };
  }

  return {
    type: "dependency",
    files: [],
    metadata: {
      totalFiles: 0,
      dependencies: {},
    },
  };
}

/**
 * Generate project overview
 */
async function fetchProjectOverview(projectId: string): Promise<CodeContext> {
  // Get project stats
  const project = await db.query.projectTables.findFirst({
    where: eq(projectTables.id, projectId),
  });

  if (!project) {
    throw new Error("Project not found");
  }

  // Get file count by type
  const allFiles = await db
    .select({
      fileName: projectFiles.fileName,
    })
    .from(projectFiles)
    .where(eq(projectFiles.projectId, projectId));

  const fileTypes = countFileTypes(allFiles.map((f) => f.fileName));
  const folders = extractFolderStructure(allFiles.map((f) => f.fileName));

  // Try to fetch root-level key files first (shortest path wins in monorepos)
  const keyFileNames = [
    "README.md",
    "package.json",
    "tsconfig.json",
    "pyproject.toml",
    "go.mod",
    "Cargo.toml",
  ];
  const keyFiles: FileContent[] = [];

  for (const fileName of keyFileNames) {
    const safe = escapeLike(fileName);
    const [file] = await db
      .select({ fileName: projectFiles.fileName, code: projectFiles.code })
      .from(projectFiles)
      .where(
        and(
          eq(projectFiles.projectId, projectId),
          or(
            ilike(projectFiles.fileName, safe),
            ilike(projectFiles.fileName, `%/${safe}`),
          ),
        ),
      )
      .orderBy(asc(sql<number>`length(${projectFiles.fileName})`))
      .limit(1);

    if (file) {
      keyFiles.push({
        path: file.fileName,
        content: file.code,
      });
    }
  }

  return {
    type: "overview",
    files: keyFiles,
    metadata: {
      totalFiles: allFiles.length,
      folders,
      stats: {
        stars: project.star,
        forks: project.forks,
        commits: project.totalCommits,
        contributors: project.totalContributors,
        fileTypes,
      },
    },
  };
}

/**
 * Categorize dependencies by type
 */
function categorizeDependencies(deps: Record<string, string>) {
  const categories = {
    frameworks: {} as Record<string, string>,
    ui: {} as Record<string, string>,
    database: {} as Record<string, string>,
    testing: {} as Record<string, string>,
    tooling: {} as Record<string, string>,
    other: {} as Record<string, string>,
  };

  const frameworkKeys = [
    "next",
    "react",
    "vue",
    "svelte",
    "angular",
    "express",
    "nest",
  ];
  const uiKeys = [
    "tailwind",
    "styled",
    "emotion",
    "mui",
    "@mui",
    "chakra",
    "mantine",
  ];
  const dbKeys = [
    "prisma",
    "drizzle",
    "pg",
    "mongodb",
    "mysql",
    "sqlite",
    "typeorm",
  ];
  const testKeys = [
    "jest",
    "vitest",
    "playwright",
    "cypress",
    "@testing-library",
    "mocha",
  ];
  const toolKeys = [
    "typescript",
    "eslint",
    "prettier",
    "webpack",
    "vite",
    "turbo",
  ];

  for (const [name, version] of Object.entries(deps)) {
    const lowerName = name.toLowerCase();

    if (frameworkKeys.some((k) => lowerName.includes(k))) {
      categories.frameworks[name] = version;
    } else if (uiKeys.some((k) => lowerName.includes(k))) {
      categories.ui[name] = version;
    } else if (dbKeys.some((k) => lowerName.includes(k))) {
      categories.database[name] = version;
    } else if (testKeys.some((k) => lowerName.includes(k))) {
      categories.testing[name] = version;
    } else if (toolKeys.some((k) => lowerName.includes(k))) {
      categories.tooling[name] = version;
    } else {
      categories.other[name] = version;
    }
  }

  return categories;
}

/**
 * Count files by extension
 */
function countFileTypes(filePaths: string[]): Record<string, number> {
  const types: Record<string, number> = {};

  filePaths.forEach((path) => {
    const ext = path.split(".").pop() || "unknown";
    types[ext] = (types[ext] || 0) + 1;
  });

  return types;
}

/**
 * Extract folder structure
 */
function extractFolderStructure(filePaths: string[]): string[] {
  const folders = new Set<string>();

  filePaths.forEach((path) => {
    const parts = path.split("/");
    if (parts.length > 1) {
      folders.add(parts[0]);
    }
  });

  return Array.from(folders).sort();
}

// ---------------------------------------------------------------------------
// CodeContext → prompt string
// ---------------------------------------------------------------------------

/**
 * Format a CodeContext (from the intent-based fetcher) into the string
 * injected into the system prompt.
 *
 * Lives beside the type it consumes so the budget it enforces is testable
 * without booting a route handler.
 */
export function formatCodeContext(
  ctx: CodeContext,
  maxTokens?: number,
): string {
  if (ctx.type === "dependency") {
    if (ctx.files.length === 0) return "";
    if (ctx.metadata.dependencies) {
      return `DEPENDENCY ANALYSIS (${ctx.files[0].path}):\n${JSON.stringify(ctx.metadata.dependencies, null, 2)}`;
    }
    return `DEPENDENCY MANIFEST (${ctx.files[0].path}):\n\`\`\`\n${ctx.files[0].content}\n\`\`\``;
  }

  if (ctx.type === "overview") {
    if (ctx.metadata.totalFiles === 0 && ctx.files.length === 0) return "";
    const stats = ctx.metadata.stats ?? {};
    const fileTypes = stats.fileTypes
      ? Object.entries(stats.fileTypes as Record<string, number>)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 10)
          .map(([ext, count]) => `  .${ext}: ${count} files`)
          .join("\n")
      : "";

    const header = `PROJECT OVERVIEW:
- Total files: ${ctx.metadata.totalFiles}
- Stars: ${stats.stars ?? "?"} | Forks: ${stats.forks ?? "?"} | Commits: ${stats.commits ?? "?"}
- Folders: ${(ctx.metadata.folders ?? []).join(", ")}

FILE TYPE BREAKDOWN:
${fileTypes}`;

    const fileSections = ctx.files.map(
      (f) => `### ${f.path}\n\`\`\`\n${f.content.slice(0, 3000)}\n\`\`\``,
    );

    if (maxTokens !== undefined && maxTokens > 0) {
      const remaining = Math.max(0, maxTokens - estimateTokens(header));
      const { included } = fitToBudget(
        fileSections.map((text) => ({ text, approxTokens: estimateTokens(text) })),
        remaining,
      );
      if (included.length === 0) return header;
      return `${header}\n\nKEY FILES:\n${included.map((i) => i.text).join("\n\n")}`;
    }

    if (fileSections.length === 0) return header;
    return `${header}\n\nKEY FILES:\n${fileSections.join("\n\n")}`;
  }

  if (ctx.files.length === 0) return "";

  // file | folder
  const parts = ctx.files.map((f) => {
    if (f.summary && !f.content) {
      return `File: ${f.path}\n${f.summary}`;
    }
    return `\`\`\`\n// File: ${f.path}\n${f.content}\n\`\`\``;
  });

  if (maxTokens === undefined || maxTokens <= 0) return parts.join("\n\n");

  const { included } = fitToBudget(
    parts.map((text) => ({ text, approxTokens: estimateTokens(text) })),
    maxTokens,
  );

  return included.map((item) => item.text).join("\n\n");
}
