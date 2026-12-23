"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";

interface IndexingStatusBadgeProps {
  embeddingStatus: string | null | undefined;
  totalFiles?: number | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
}

export function IndexingStatusBadge({
  embeddingStatus,
  totalFiles,
  indexedFileCount,
  totalFileCount,
}: IndexingStatusBadgeProps) {
  const waiting =
    embeddingStatus === "pending" || embeddingStatus === "processing";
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
        : embeddingStatus === "processing"
          ? "Indexing"
          : embeddingStatus === "pending"
            ? "Queued for indexing"
            : "Index status unavailable";

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        isReady &&
          "border-[var(--ws-ok-border)] bg-[var(--ws-ok-bg)] text-gv-moss",
        (isPartial || waiting) &&
          "border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] text-gv-amber",
        isFailed &&
          "border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] text-gv-ember",
        !isReady &&
          !isPartial &&
          !waiting &&
          !isFailed &&
          "border-border bg-muted/60 text-muted-foreground",
      )}
    >
      {waiting ? (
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
            isFailed && "bg-gv-ember",
            !isReady && !isPartial && !isFailed && "bg-muted-foreground",
          )}
          aria-hidden="true"
        />
      )}
      {label}
    </Badge>
  );
}
