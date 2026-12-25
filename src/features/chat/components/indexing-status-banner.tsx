"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Loader2,
  RefreshCw,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/src/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";

export interface IndexingStateInfo {
  status: string;
  progress: number;
  error?: string | null;
  indexedFileCount?: number;
  totalFileCount?: number;
}

interface IndexingStatusBannerProps {
  projectName?: string;
  state: IndexingStateInfo;
  onGenerate: () => void;
  onCancel?: () => void;
  busy?: boolean;
  compact?: boolean;
  className?: string;
}

export function IndexingStatusBanner({
  projectName,
  state,
  onGenerate,
  onCancel,
  busy = false,
  compact = false,
  className,
}: IndexingStatusBannerProps) {
  const {
    status,
    progress,
    error,
    indexedFileCount = 0,
    totalFileCount = 0,
  } = state;
  const label = projectName ?? "this project";

  if (status === "processing") {
    return (
      <div
        role="status"
        className={cn(
          "border-primary/25 bg-primary/5 space-y-2 rounded-lg border",
          compact ? "px-3 py-2" : "px-3.5 py-3",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
            <Loader2 className="text-primary h-3.5 w-3.5 shrink-0 motion-safe:animate-spin" />
            <span className="text-muted-foreground truncate">
              Indexing{" "}
              <span className="text-foreground font-medium">{label}</span>
            </span>
            <span className="text-foreground shrink-0 font-mono text-xs tabular-nums">
              {Math.max(0, Math.min(100, progress))}%
            </span>
          </div>
          {onCancel && (
            <Button
              disabled={busy}
              onClick={onCancel}
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive h-7 shrink-0 cursor-pointer gap-1 px-2 text-xs"
            >
              <X className="h-3 w-3" />
              Cancel
            </Button>
          )}
        </div>
        <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="bg-primary h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
        {totalFileCount > 0 && (
          <p className="text-muted-foreground font-mono text-[11px] tabular-nums">
            {indexedFileCount} of {totalFileCount} files indexed
          </p>
        )}
      </div>
    );
  }

  if (status === "completed") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          compact ? "px-3 py-2" : "px-3.5 py-2.5",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs text-emerald-700 sm:text-sm dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Ready for codebase chat</span>
          {totalFileCount > 0 && (
            <span className="text-muted-foreground hidden text-xs sm:inline">
              ({indexedFileCount || totalFileCount} files indexed)
            </span>
          )}
        </div>
        <Button
          disabled={busy}
          onClick={onGenerate}
          size="sm"
          variant="ghost"
          className="text-muted-foreground hover:text-foreground h-7 shrink-0 cursor-pointer gap-1 px-2 text-xs"
        >
          <RefreshCw className="h-3 w-3" />
          Re-index
        </Button>
      </div>
    );
  }

  if (status === "partial") {
    return (
      <div
        role="status"
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5",
          compact ? "px-3 py-2" : "px-3.5 py-2.5",
          className,
        )}
      >
        <div className="flex min-w-0 items-start gap-2 text-xs text-amber-800 sm:text-sm dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0">
            Partial index. Answers cover indexed files only.{" "}
            {error && (
              <span className="text-muted-foreground text-xs">{error}</span>
            )}
          </span>
        </div>
        <Button
          disabled={busy}
          onClick={onGenerate}
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 cursor-pointer gap-1 px-2 text-xs"
        >
          <RefreshCw className="h-3 w-3" />
          Re-index
        </Button>
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div
        role="alert"
        className={cn(
          "border-destructive/30 bg-destructive/5 flex flex-wrap items-center justify-between gap-2 rounded-lg border",
          compact ? "px-3 py-2" : "px-3.5 py-2.5",
          className,
        )}
      >
        <div className="text-destructive flex min-w-0 items-start gap-2 text-xs sm:text-sm">
          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">
            {error || `Indexing failed for ${label}`}
          </span>
        </div>
        <Button
          disabled={busy}
          onClick={onGenerate}
          size="sm"
          variant="outline"
          className="h-7 shrink-0 cursor-pointer gap-1 px-2.5 text-xs"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-xl border dark:border-white/[0.07] dark:bg-[#1e1e24]/70",
        compact ? "px-3 py-2" : "px-3.5 py-2.5",
        className,
      )}
    >
      <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs sm:text-sm">
        <Database className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">
          Index required for{" "}
          <span className="text-foreground font-medium">{label}</span>
        </span>
      </div>
      <Button
        disabled={busy}
        onClick={onGenerate}
        size="sm"
        variant="default"
        className="h-7 shrink-0 cursor-pointer gap-1.5 px-2.5 text-xs"
      >
        <Zap className="h-3 w-3" />
        Generate index
      </Button>
    </div>
  );
}
