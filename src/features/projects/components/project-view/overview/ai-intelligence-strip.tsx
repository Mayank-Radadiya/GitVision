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
import { formatCount, formatTokens } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { CoverageMeter } from "../charts/coverage-meter";
import { describeIndexEconomy, describeIndexHealth } from "./index-health";
import type { ProjectTab } from "@/features/projects/types/project.types";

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
  critical:
    "border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] text-gv-ember",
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
  const quickPrompts = useMemo(() => buildQuickPrompts(languages), [languages]);

  if (isLoading && !embeddingStatus) {
    return (
      <section aria-label="AI intelligence" className="overview-ai-hub p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-80 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-8 w-20 rounded-lg" />
        </div>
        <Skeleton className="mt-4 h-1.5 w-full rounded-full" />
        <div className="mt-4 flex flex-wrap gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-44 rounded-lg" />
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
  const inFlight =
    isIndexingInFlight(embeddingStatus ?? "") ||
    embeddingStatus === "pending";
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
      className="overview-ai-hub min-w-0 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            className="border-[var(--ws-accent-border)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border"
            aria-hidden="true"
          >
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2
                  id="ai-intelligence-heading"
                  className="text-foreground text-sm font-semibold tracking-tight"
                >
                  AI intelligence
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    TONE_PILL[health.tone],
                  )}
                >
                  <span className="relative flex size-1.5" aria-hidden="true">
                    {inFlight && (
                      <span
                        className={cn(
                          "absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:animate-none",
                          TONE_DOT[health.tone],
                        )}
                      />
                    )}
                    <span
                      className={cn(
                        "relative inline-flex size-1.5 rounded-full",
                        TONE_DOT[health.tone],
                      )}
                    />
                  </span>
                  {health.label}
                </span>
                {total > 0 && (
                  <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                    {formatCount(embedded)} / {formatCount(total)}{" "}
                    {total === 1 ? "file" : "files"} indexed
                    {hasConsideredSubset && (
                      <> · {formatCount(totalFileCount ?? 0)} considered</>
                    )}
                  </span>
                )}
              </div>

              {coverage !== null && (
                <div className="shrink-0 text-right">
                  <span
                    className={cn(
                      "block font-mono text-lg leading-none font-semibold tracking-tight tabular-nums sm:text-2xl",
                      health.tone === "ready"
                        ? "text-gv-moss"
                        : health.tone === "critical"
                          ? "text-gv-ember"
                          : health.tone === "warning" ||
                              health.tone === "working"
                            ? "text-gv-amber"
                            : "text-foreground",
                    )}
                  >
                    {`${coverage.toFixed(coverage < 100 && coverage > 0 ? 1 : 0)}%`}
                  </span>
                  <span className="text-[var(--ws-subtle)] mt-1 block font-mono text-[9px] leading-none tracking-wider uppercase sm:text-[10px]">
                    coverage
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground max-w-3xl text-[13px] leading-relaxed">
                {briefing?.summary ? briefing.summary : health.headline}
              </p>

              {embeddingStatus === "failed" && onSync && (
                <Button
                  size="sm"
                  onClick={onSync}
                  disabled={isSyncing}
                  className="h-8 shrink-0 gap-1.5 rounded-lg text-xs transition-all duration-150 active:scale-[0.98]"
                >
                  {isSyncing ? (
                    <Loader2
                      className="size-3.5 animate-spin"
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
                  className="h-8 shrink-0 gap-1.5 rounded-lg text-xs transition-all duration-150 active:scale-[0.98]"
                >
                  Explore available files
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {total > 0 && (
        <div className="mt-3.5">
          <CoverageMeter
            bands={{ embedded, skipped, unconsidered }}
            progress={
              embeddingStatus === "processing"
                ? (embeddingProgress ?? 0)
                : null
            }
            remainderLabel={
              isTerminalIndexed
                ? "Not considered"
                : embeddingStatus === "failed"
                  ? "Not indexed"
                  : "Remaining"
            }
            showLegend={showLegend}
          />
          {economy && (
            <details className="group mt-2">
              <summary className="text-[var(--ws-subtle)] hover:text-foreground inline-flex cursor-pointer list-none items-center gap-1 font-mono text-[11px] transition-colors [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  className="size-3 transition-transform duration-200 group-open:rotate-180"
                  aria-hidden="true"
                />
                <span>
                  Index details · {formatCount(chunks ?? 0)} chunks ·{" "}
                  {formatTokens(tokens ?? 0)} tokens
                </span>
              </summary>
              <dl className="overview-details-body border-border mt-2 flex flex-wrap gap-x-6 gap-y-1.5 border-t pt-2 text-[11px]">
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-muted-foreground">Tokens / chunk</dt>
                  <dd className="text-foreground font-mono font-medium tabular-nums">
                    {formatCount(economy.tokensPerChunk)}
                  </dd>
                </div>
                {economy.chunksPerFile !== null && (
                  <div className="flex items-baseline gap-1.5">
                    <dt className="text-muted-foreground">Chunks / file</dt>
                    <dd className="text-foreground font-mono font-medium tabular-nums">
                      {economy.chunksPerFile.toFixed(1)}
                    </dd>
                  </div>
                )}
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-muted-foreground">Indexed tokens</dt>
                  <dd className="text-foreground font-mono font-medium tabular-nums">
                    {formatTokens(tokens ?? 0)}
                  </dd>
                </div>
              </dl>
            </details>
          )}
        </div>
      )}

      {(embeddingStatus === "failed" || embeddingStatus === "partial") &&
        embeddingError && (
          <p
            className={cn(
              "mt-3 rounded-lg border px-3 py-2 text-xs leading-relaxed break-words",
              embeddingStatus === "failed"
                ? "border-[var(--ws-bad-border)] bg-[var(--ws-bad-bg)] text-gv-ember"
                : "border-border bg-[var(--ws-surface-inset)] text-muted-foreground",
            )}
          >
            {embeddingError}
          </p>
        )}

      <div className="border-border/80 mt-3.5 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="text-[var(--ws-subtle)] text-[11px] font-medium sm:mr-1">
          {canAsk ? "Ask about:" : "Quick prompts unavailable until indexed"}
        </span>
        <div className="grid grid-cols-1 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          {quickPrompts.map(({ label, prompt, Icon }) => (
            <button
              key={label}
              type="button"
              disabled={!canAsk || isAskingAI}
              onClick={() => handlePromptClick(prompt)}
              title={
                canAsk
                  ? `Open project chat with: "${prompt}"`
                  : "Quick prompts become available once indexing completes"
              }
              className={cn(
                "group border-border bg-[var(--ws-surface-inset)] text-foreground inline-flex h-8 w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all duration-150 sm:w-auto sm:justify-start",
                "hover:border-[var(--ws-accent-border)] hover:bg-[var(--ws-accent-soft)] hover:text-[var(--ws-accent-text)] active:scale-[0.98]",
                "disabled:hover:border-border disabled:hover:bg-[var(--ws-surface-inset)] disabled:hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50",
              )}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Icon
                  className="text-muted-foreground group-hover:text-[var(--ws-accent-text)] size-3.5 shrink-0 transition-colors"
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </span>
              <ArrowUpRight
                className="text-[var(--ws-subtle)] group-hover:text-[var(--ws-accent-text)] size-3 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export { AiIntelligenceStrip, buildQuickPrompts };
export default memo(AiIntelligenceStrip);
