"use client";

import { memo, useMemo } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  FileText,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { LanguageEntry, RepoBriefing } from "@/db/schema";
import {
  isIndexingInFlight,
  isSearchableIndexingStatus,
} from "@/src/lib/indexing-status";
import {
  formatCount,
  formatRelativeShort,
  formatTokens,
} from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { CoverageMeter } from "../charts/coverage-meter";
import { describeIndexEconomy, describeIndexHealth } from "./index-health";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { useNow } from "./use-now";

interface PromptAction {
  label: string;
  prompt: string;
  Icon: LucideIcon;
}

function buildQuickPrompts(languages: LanguageEntry[]): PromptAction[] {
  const topLanguages = [...languages]
    .sort((a, b) => (b.size || 0) - (a.size || 0))
    .slice(0, 2)
    .map((entry) => entry.name)
    .filter(Boolean);
  const stackLabel = topLanguages.join(" and ");

  return [
    {
      label: "Explain repo architecture",
      prompt: stackLabel
        ? `Explain the high-level architecture of this ${stackLabel} repository.`
        : "Explain the high-level architecture and structure of this repository.",
      Icon: Layers,
    },
    {
      label: "Summarize key files",
      prompt:
        "Summarize the most important files in this repository and how they fit together.",
      Icon: FileText,
    },
    {
      label: "Find potential bugs or risks",
      prompt:
        "Review this repository for potential bugs, edge cases, or security risks.",
      Icon: ShieldAlert,
    },
    {
      label: "Trace entry points",
      prompt:
        "Trace the main entry points and primary execution flows in this repository.",
      Icon: GitBranch,
    },
  ];
}

interface AiIntelligenceStripProps {
  embeddingStatus?: string | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
  totalFiles?: number | null;
  embeddingProgress?: number | null;
  embeddingError?: string | null;
  lastEmbeddingAttempt?: Date | string | null;
  lastSyncedAt?: Date | string | null;
  chunks?: number | null;
  tokens?: number | null;
  languages: LanguageEntry[];
  briefing?: RepoBriefing | null;
  isLoading?: boolean;
  onAskAI?: () => void;
  onAskAIWithPrompt?: (prompt: string) => void;
  isAskingAI?: boolean;
  onSync?: () => void;
  isSyncing?: boolean;
  onNavigate?: (tab: ProjectTab) => void;
}

const TONE_PILL: Record<string, string> = {
  ready: "border-[var(--ws-ok-border)] bg-[var(--ws-ok-bg)] text-gv-moss",
  working:
    "border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] text-gv-amber",
  warning:
    "border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] text-gv-amber",
  critical: "border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] text-gv-ember",
  idle: "border-border bg-[var(--ws-surface-inset)] text-muted-foreground",
};

const TONE_DOT: Record<string, string> = {
  ready: "bg-gv-moss",
  working: "bg-gv-amber",
  warning: "bg-gv-amber",
  critical: "bg-gv-ember",
  idle: "bg-muted-foreground",
};

function AiIntelligenceStrip({
  embeddingStatus,
  indexedFileCount,
  totalFileCount,
  totalFiles,
  embeddingProgress,
  embeddingError,
  lastSyncedAt,
  chunks,
  tokens,
  languages,
  briefing,
  isLoading,
  onAskAI,
  onAskAIWithPrompt,
  isAskingAI,
  onSync,
  isSyncing,
  onNavigate,
}: AiIntelligenceStripProps) {
  const promptLanguages = useMemo(() => {
    if (languages.length > 0) return languages;
    return (briefing?.techStack ?? []).map((name) => ({
      name,
      color: null,
      size: 0,
      percentage: 0,
    }));
  }, [languages, briefing]);
  const quickPrompts = useMemo(
    () => buildQuickPrompts(promptLanguages),
    [promptLanguages],
  );
  const now = useNow();

  if (isLoading && !embeddingStatus) {
    return (
      <section
        aria-label="Loading AI intelligence"
        className={cn("project-overview-hero", "space-y-4 p-4 sm:p-5")}
      >
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-56 max-w-full" />
        <div className="project-overview-prompts">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-lg" />
          ))}
        </div>
      </section>
    );
  }

  const embedded = Math.max(0, indexedFileCount ?? 0);
  const isTerminalIndexed =
    embeddingStatus === "completed" || embeddingStatus === "partial";
  // Only report files as deliberately skipped once indexing reached a
  // completed or capped-partial state. During queued, processing, or failed
  // runs, remaining files are still unindexed — painting them amber as
  // "skipped" misrepresents an in-flight or failed run as a policy cap.
  const skipped = isTerminalIndexed
    ? Math.max((totalFileCount ?? 0) - embedded, 0)
    : 0;
  const repoTotal = Math.max(totalFiles ?? 0, totalFileCount ?? 0, embedded);
  const unconsidered = isTerminalIndexed
    ? Math.max(repoTotal - Math.max(totalFileCount ?? 0, embedded), 0)
    : Math.max(repoTotal - embedded, 0);
  const total = embedded + skipped + unconsidered;
  const coverage = total > 0 ? (embedded / total) * 100 : null;
  const health = describeIndexHealth(embeddingStatus, {
    embedded,
    skipped,
    unconsidered,
  });
  const inFlight = isIndexingInFlight(embeddingStatus ?? "");
  const canAsk = isSearchableIndexingStatus(embeddingStatus ?? "");
  const economy = describeIndexEconomy({
    chunks,
    tokens,
    indexedFiles: embedded,
  });
  const showLegend = skipped > 0 || unconsidered > 0;
  const hasConsideredSubset =
    isTerminalIndexed &&
    (totalFileCount ?? 0) > 0 &&
    (totalFiles ?? 0) > (totalFileCount ?? 0);

  const handlePromptClick = (prompt: string) => {
    if (!canAsk || isAskingAI) return;
    if (onAskAIWithPrompt) onAskAIWithPrompt(prompt);
    else onAskAI?.();
  };

  return (
    <section
      aria-labelledby="ai-intelligence-heading"
      className="project-overview-hero min-w-0 p-4 sm:p-5"
    >
      <div className="project-overview-hero-heading">
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ws-accent-border)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)]"
              aria-hidden="true"
            >
              <Sparkles className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <h2
                id="ai-intelligence-heading"
                className="text-foreground text-xl leading-tight font-semibold tracking-tight"
              >
                AI intelligence
              </h2>
              {(briefing?.summary || !canAsk) && (
                <p className="text-muted-foreground mt-1 max-w-[65ch] text-sm leading-relaxed wrap-break-word">
                  {briefing?.summary || health.headline}
                </p>
              )}
            </div>
          </div>

          {(embeddingStatus === "failed" || embeddingStatus === "partial") &&
            embeddingError && (
              <p
                className={cn(
                  "mt-3 text-xs wrap-break-word",
                  embeddingStatus === "failed"
                    ? "text-gv-ember"
                    : "text-gv-amber",
                )}
              >
                {embeddingError}
              </p>
            )}
          {embeddingStatus === "failed" && onSync && (
            <Button
              size="sm"
              onClick={onSync}
              disabled={isSyncing}
              className="mt-3 h-8 rounded-lg"
            >
              {isSyncing ? (
                <Loader2
                  className="size-3.5 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
              {isSyncing ? "Queueing…" : "Retry file sync"}
            </Button>
          )}
          {!canAsk && embeddingStatus !== "failed" && onNavigate && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigate("files")}
              className="mt-3 h-8 rounded-lg text-xs"
            >
              Browse code
            </Button>
          )}
        </div>

        <div className="project-overview-index">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
                TONE_PILL[health.tone],
              )}
            >
              <span className="relative flex size-1.5" aria-hidden="true">
                {inFlight && (
                  <span className="bg-gv-amber absolute size-full rounded-full opacity-60 motion-safe:animate-ping" />
                )}
                <span
                  className={cn(
                    "relative size-full rounded-full",
                    TONE_DOT[health.tone],
                  )}
                />
              </span>
              {embeddingStatus === "completed" ? "Ready to ask" : health.label}
            </span>
            {coverage !== null && (
              <span className="text-muted-foreground font-mono text-xs tabular-nums">
                {coverage.toFixed(coverage < 100 && coverage > 0 ? 1 : 0)}%
                <span className="sr-only"> index coverage</span>
              </span>
            )}
          </div>

          {total > 0 && (
            <>
              <p className="text-foreground mt-2 text-xs font-medium tabular-nums">
                {formatCount(embedded)} / {formatCount(total)}{" "}
                {total === 1 ? "file" : "files"} indexed
                {hasConsideredSubset && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({formatCount(totalFileCount ?? 0)} considered)
                  </span>
                )}
              </p>
              <div className="mt-1.5">
                <CoverageMeter
                  bands={{ embedded, skipped, unconsidered }}
                  progress={inFlight ? (embeddingProgress ?? 0) : null}
                  remainderLabel={
                    isTerminalIndexed
                      ? "Not considered"
                      : embeddingStatus === "failed"
                        ? "Not indexed"
                        : "Remaining"
                  }
                  showLegend={showLegend}
                />
              </div>
            </>
          )}
          {lastSyncedAt && (
            <p className="text-muted-foreground mt-2 text-xs">
              {now
                ? `Files synced ${formatRelativeShort(lastSyncedAt, now)}`
                : "Files synced"}
            </p>
          )}
          {economy && (
            <details className="group mt-1.5">
              <summary className="hover:text-foreground inline-flex cursor-pointer list-none items-center gap-1 rounded-sm text-xs text-[var(--ws-subtle)] transition-colors [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  className="size-3 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
                Index details
              </summary>
              <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                {formatCount(chunks ?? 0)} chunks, {formatTokens(tokens ?? 0)}{" "}
                tokens
              </p>
              <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                {formatCount(economy.tokensPerChunk)} tokens per chunk
              </p>
            </details>
          )}
        </div>
        <div className="project-overview-quick-actions">
          {!canAsk && (
            <p className="text-muted-foreground mb-2 text-xs">
              Prompts are available once the index is searchable.
            </p>
          )}
          <div className="project-overview-prompts">
            {quickPrompts.map(({ label, prompt, Icon }) => (
              <button
                key={label}
                type="button"
                disabled={!canAsk || isAskingAI}
                onClick={() => handlePromptClick(prompt)}
                title={canAsk ? prompt : undefined}
                className="group border-border text-foreground flex min-w-0 items-center gap-2 rounded-lg border bg-[var(--ws-surface-inset)] px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-150 hover:border-[var(--ws-accent-border)] hover:text-[var(--ws-accent-text)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Icon
                  className="size-3.5 shrink-0 text-[var(--ws-accent-text)]"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">{label}</span>
                <ArrowUpRight
                  className="hidden size-3 shrink-0 text-[var(--ws-accent-text)] sm:block"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export { AiIntelligenceStrip, buildQuickPrompts };
export default memo(AiIntelligenceStrip);
