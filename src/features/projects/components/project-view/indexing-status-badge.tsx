"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";

interface IndexingStatusBadgeProps {
  staticQueue?: boolean;
  embeddingStatus: string | null | undefined;
  totalFiles?: number | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
}

export function IndexingStatusBadge({
  staticQueue = false,
  embeddingStatus,
  totalFiles,
  indexedFileCount,
  totalFileCount,
}: IndexingStatusBadgeProps) {
  const waiting =
    embeddingStatus === "pending" || embeddingStatus === "processing";
  const isProcessing = embeddingStatus === "processing";
  const isPending = embeddingStatus === "pending";
  const isReady = embeddingStatus === "completed";
  const isPartial = embeddingStatus === "partial";
  const isFailed = embeddingStatus === "failed";
  const total = totalFileCount || totalFiles;
  const label = isReady
    ? "AI ready"
    : isPartial
      ? total
        ? `Partial index — indexed ${indexedFileCount ?? 0} of ${total} files`
        : "Partial index — some files not indexed"
      : isFailed
        ? "Indexing failed"
        : isProcessing
          ? "Indexing"
          : isPending
            ? "Queued for indexing"
            : "Index status unavailable";

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        isReady &&
          "text-gv-moss border-[var(--ws-ok-border)] bg-[var(--ws-ok-bg)]",
        isPartial &&
          "text-gv-amber border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)]",
        isProcessing &&
          "text-[var(--ws-accent-text)] border-[var(--ws-accent-border)] bg-[var(--ws-accent-soft)]",
        isPending &&
          "border-border bg-[var(--ws-surface-inset)] text-muted-foreground",
        isFailed &&
          "text-gv-ember border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)]",
        !isReady &&
          !isPartial &&
          !waiting &&
          !isFailed &&
          "border-border bg-[var(--ws-surface-inset)] text-muted-foreground",
      )}
    >
      {waiting && (!staticQueue || isProcessing) ? (
        <Loader2
          className="size-3 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <span
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            isReady && "bg-gv-moss",
            isPartial && "bg-gv-amber",
            isProcessing && "bg-[var(--ws-accent-text)]",
            isFailed && "bg-gv-ember",
            (isPending || (!isReady && !isPartial && !isFailed && !waiting)) &&
              "bg-muted-foreground",
          )}
          aria-hidden="true"
        />
      )}
      {label}
    </Badge>
  );
}
