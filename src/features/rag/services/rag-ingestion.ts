/**
 * Code ingestion pipeline for RAG
 * Processes project files, chunks them, generates embeddings, and stores in database
 */

import { db } from "@/db";
import { projectFiles, codeEmbeddings } from "@/db/schema";
import { and, eq, gte, sql } from "drizzle-orm";
import { chunkCode, computeHash, detectLanguage } from "./code-chunker";
import {
  generateEmbeddingsBatch,
  preprocessCodeForEmbedding,
} from "./embeddings";
import { logger } from "@/src/lib/logger";

export interface IngestionResult {
  fileId: string;
  filePath: string;
  chunksProcessed: number;
  embeddingsGenerated: number;
  skipped: boolean;
  error?: string;
}

/**
 * Process a single file: chunk it, generate embeddings, and store in database
 * Uses hash-based change detection to skip unchanged files
 */
export async function processFileForRag(
  fileId: string,
  filePath: string,
  code: string,
  projectId: string,
  options?: { force?: boolean; sourceHash?: string },
): Promise<IngestionResult> {
  try {
    logger.debug(`[RAG-FILE] Processing: ${filePath}`);

    // Keep projectFiles.hash aligned with the full stored source code when a
    // caller passes a truncated slice (e.g. MAX_EMBEDDING_FILE_CHARS), so
    // resyncRepositoryFiles does not re-embed unchanged oversized files forever.
    const targetHash = options?.sourceHash ?? computeHash(code);

    if (!options?.force) {
      // Check if embeddings already exist for this file
      const existingEmbeddings = await db
        .select({ id: codeEmbeddings.id })
        .from(codeEmbeddings)
        .where(eq(codeEmbeddings.fileId, fileId))
        .limit(1);

      // Check file hash
      const existingFile = await db
        .select({ hash: projectFiles.hash })
        .from(projectFiles)
        .where(eq(projectFiles.id, fileId))
        .limit(1);

      // Skip ONLY if hash matches AND embeddings exist
      if (
        existingFile.length > 0 &&
        existingFile[0].hash === targetHash &&
        existingEmbeddings.length > 0
      ) {
        logger.debug(`[RAG-FILE] ⏭️  Skipping ${filePath} (unchanged)`);
        return {
          fileId,
          filePath,
          chunksProcessed: 0,
          embeddingsGenerated: 0,
          skipped: true,
        };
      }
    }

    logger.info(`[RAG-FILE] 🔄 Generating embeddings for: ${filePath}`);

    // Detect language
    const language = detectLanguage(filePath);

    // Chunk the code (overlap 100 = the chunkCode default; 50 would create
    // inconsistent chunk boundaries vs. other callers)
    const chunks = chunkCode(code, filePath, 400, 100);

    if (chunks.length === 0) {
      await db.delete(codeEmbeddings).where(eq(codeEmbeddings.fileId, fileId));
      await db
        .update(projectFiles)
        .set({
          hash: targetHash,
          language: language || "unknown",
          updatedAt: new Date(),
        })
        .where(eq(projectFiles.id, fileId));
      return {
        fileId,
        filePath,
        chunksProcessed: 0,
        embeddingsGenerated: 0,
        skipped: false,
      };
    }

    // Prepare chunks for embedding with context
    const chunksForEmbedding = chunks.map((chunk, index) => ({
      content: preprocessCodeForEmbedding(chunk.content, filePath, chunk.type),
      index,
    }));

    // Generate embeddings BEFORE deleting existing rows or advancing the file
    // hash, so a provider outage or partial batch never destroys a valid index
    // and never causes the next run to skip a half-indexed file.
    const embeddingsResults = await generateEmbeddingsBatch(chunksForEmbedding);

    const missing = chunks.length - embeddingsResults.length;
    if (missing > 0) {
      logger.warn(
        `[RAG-FILE] ⚠️ Incomplete embeddings for ${filePath}: ${embeddingsResults.length}/${chunks.length} — preserving existing index`,
      );
      return {
        fileId,
        filePath,
        chunksProcessed: chunks.length,
        embeddingsGenerated: embeddingsResults.length,
        skipped: false,
        error: `Embedding provider returned ${embeddingsResults.length} of ${chunks.length} chunks`,
      };
    }

    // Create embedding records
    const embeddingRecords = embeddingsResults.map((result) => {
      const chunk = chunks[result.index];
      return {
        projectId,
        fileId,
        filePath,
        chunkIndex: result.index,
        chunkContent: chunk.content,
        embedding: result.embedding,
        tokenCount: chunk.tokenCount,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    });

    // Upsert chunks in place on (file_id, chunk_index) so neon-http never
    // leaves a zero-row window on mid-batch failure and concurrent re-embeds
    // cannot crash with 23505 unique-constraint violations. Then prune any
    // trailing chunks left over when a file shrank.
    const batchSize = 100;
    for (let i = 0; i < embeddingRecords.length; i += batchSize) {
      const batch = embeddingRecords.slice(i, i + batchSize);
      await db
        .insert(codeEmbeddings)
        .values(batch)
        .onConflictDoUpdate({
          target: [codeEmbeddings.fileId, codeEmbeddings.chunkIndex],
          set: {
            projectId: sql`excluded.project_id`,
            filePath: sql`excluded.file_path`,
            chunkContent: sql`excluded.chunk_content`,
            embedding: sql`excluded.embedding`,
            tokenCount: sql`excluded.token_count`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    await db
      .delete(codeEmbeddings)
      .where(
        and(
          eq(codeEmbeddings.fileId, fileId),
          gte(codeEmbeddings.chunkIndex, chunks.length),
        ),
      );

    // Advance file hash and language ONLY after the new embeddings landed.
    await db
      .update(projectFiles)
      .set({
        hash: targetHash,
        language: language || "unknown",
        updatedAt: new Date(),
      })
      .where(eq(projectFiles.id, fileId));

    logger.info(
      `[RAG-FILE] ✓ ${filePath}: ${chunks.length} chunks, ${embeddingsResults.length} embeddings`,
    );

    return {
      fileId,
      filePath,
      chunksProcessed: chunks.length,
      embeddingsGenerated: embeddingsResults.length,
      skipped: false,
    };
  } catch (error) {
    logger.error(`Error processing file ${filePath}`, { error, filePath });
    return {
      fileId,
      filePath,
      chunksProcessed: 0,
      embeddingsGenerated: 0,
      skipped: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
