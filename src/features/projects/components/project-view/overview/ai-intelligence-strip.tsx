"use client";

import { memo, useMemo, useState, type FormEvent } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  FileCode2,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { LanguageEntry, RepoBriefing } from "@/db/schema";
import { CHAT_TURN_COST } from "@/src/lib/credits-constants";
import { isSearchableIndexingStatus } from "@/src/lib/indexing-status";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { describeIndexHealth } from "./index-health";
import type { ProjectTab } from "@/features/projects/types/project.types";

export interface PromptAction {
  label: string;
  prompt: string;
  Icon: LucideIcon;
}

function basename(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}

function compactLabel(text: string, maxLen = 40): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Generates exactly 4 suggested questions grounded in this repository's real
 * briefing (contracts/modules, entry points, stack) and detected languages.
 * Never invents file paths, contract names, or README assumptions.
 */
function buildQuickPrompts(
  languages: LanguageEntry[],
  briefing?: RepoBriefing | null,
): PromptAction[] {
  const prompts: PromptAction[] = [];
  const seen = new Set<string>();

  const push = (item: PromptAction) => {
    const promptKey = item.prompt.trim().toLowerCase();
    const labelKey = item.label.trim().toLowerCase();
    if (!promptKey || seen.has(promptKey) || seen.has(`label:${labelKey}`) || prompts.length >= 4) {
      return;
    }
    seen.add(promptKey);
    seen.add(`label:${labelKey}`);
    prompts.push(item);
  };

  const components = briefing?.keyComponents ?? [];
  const entryPoints = briefing?.entryPoints ?? [];

  const topLanguages = (
    languages.length > 0
      ? [...languages]
          .sort((a, b) => (b.size || 0) - (a.size || 0))
          .map((entry) => entry.name)
      : (briefing?.techStack ?? [])
  )
    .filter(Boolean)
    .slice(0, 2);
  const stackLabel = topLanguages.join(" and ");
  const hasSolidity = topLanguages.some(
    (name) => name.toLowerCase() === "solidity",
  );

  // 1. First real contract / module from the briefing.
  const firstComponent = components.find((item) => item?.name?.trim());
  const firstComponentName = firstComponent?.name?.trim() ?? "";
  if (firstComponentName) {
    const citedPath =
      firstComponent?.citations?.[0]?.path?.trim() ||
      firstComponent?.paths?.[0]?.trim() ||
      null;
    push({
      label: compactLabel(`How ${firstComponentName} works`),
      prompt: citedPath
        ? `Explain how ${firstComponentName} (${citedPath}) works and its main responsibilities.`
        : `Explain how ${firstComponentName} works and how it interacts with the rest of this repository.`,
      Icon: Layers,
    });
  }

  // 2. First real entry point from the briefing.
  const firstEntry = entryPoints.find((item) => item?.path?.trim());
  const firstEntryPath = firstEntry?.path?.trim() ?? "";
  if (firstEntryPath) {
    const entryName = firstEntry?.label?.trim() || basename(firstEntryPath);
    push({
      label: compactLabel(`Trace ${entryName}`),
      prompt: `Trace the execution flow starting from ${firstEntryPath}${firstEntry?.line ? ` around line ${firstEntry.line}` : ""}.`,
      Icon: GitBranch,
    });
  }

  // 3. Second real contract / module if available.
  const secondComponent = components
    .filter((item) => item !== firstComponent)
    .find((item) => item?.name?.trim());
  const secondComponentName = secondComponent?.name?.trim() ?? "";
  if (secondComponentName) {
    const citedPath =
      secondComponent?.citations?.[0]?.path?.trim() ||
      secondComponent?.paths?.[0]?.trim() ||
      null;
    push({
      label: compactLabel(`Review ${secondComponentName}`),
      prompt: citedPath
        ? `Review ${secondComponentName} (${citedPath}) for edge cases, assumptions, and failure modes.`
        : `Review ${secondComponentName} for edge cases, assumptions, and failure modes.`,
      Icon: FileCode2,
    });
  }

  // 4. Risk / invariants question grounded in stack or primary contract/module.
  if (hasSolidity) {
    const target = firstComponentName || firstEntry?.label?.trim() || "";
    push({
      label: target
        ? compactLabel(`Check ${target} risks`)
        : "Check contract permissions & risks",
      prompt: target
        ? `Check ${target} for reentrancy, access control, integer/accounting edge cases, and state-transition risks.`
        : "Check the Solidity contracts for access control, reentrancy, state-transition risks, and invariants.",
      Icon: ShieldAlert,
    });
  } else if (firstComponentName) {
    push({
      label: compactLabel(`Risks in ${firstComponentName}`),
      prompt: `Identify potential bugs, security risks, or unhandled edge cases in ${firstComponentName} and related files.`,
      Icon: ShieldAlert,
    });
  }

  // Fill remaining slots honestly without inventing filenames or README claims.
  push({
    label: "Explain repo architecture",
    prompt: stackLabel
      ? `Explain the high-level architecture of this ${stackLabel} repository.`
      : "Explain the high-level architecture and structure of this repository.",
    Icon: Layers,
  });
  push({
    label: "Summarize key files",
    prompt:
      "Summarize the most important source files in this repository and how they fit together.",
    Icon: FileCode2,
  });
  push({
    label: "Trace entry points",
    prompt:
      "Trace the main entry points and primary execution flows in this repository.",
    Icon: GitBranch,
  });
  push({
    label: "Find potential bugs or risks",
    prompt:
      "Review this repository for potential bugs, edge cases, or security risks.",
    Icon: ShieldAlert,
  });

  return prompts.slice(0, 4);
}

interface AiIntelligenceStripProps {
  embeddingStatus?: string | null;
  indexedFileCount?: number | null;
  totalFileCount?: number | null;
  totalFiles?: number | null;
  embeddingProgress?: number | null;
  embeddingError?: string | null;
  lastEmbeddingAttempt?: Date | string | null;
  syncStatus?: string | null;
  lastSyncedAt?: Date | string | null;
  createdAt?: Date | string | null;
  lastSyncError?: string | null;
  chunks?: number | null;
  tokens?: number | null;
  languages: LanguageEntry[];
  briefing?: RepoBriefing | null;
  creditsRemaining?: number | null;
  isLoading?: boolean;
  onAskAI?: () => void;
  onAskAIWithPrompt?: (prompt: string) => void;
  isAskingAI?: boolean;
  onSync?: () => void;
  isSyncing?: boolean;
  onNavigate?: (tab: ProjectTab) => void;
}

function AiIntelligenceStrip({
  embeddingStatus,
  indexedFileCount,
  totalFileCount,
  totalFiles,
  embeddingError,
  languages,
  briefing,
  creditsRemaining = null,
  isLoading,
  onAskAI,
  onAskAIWithPrompt,
  isAskingAI,
  onSync,
  isSyncing,
  onNavigate,
}: AiIntelligenceStripProps) {
  const [question, setQuestion] = useState("");
  const quickPrompts = useMemo(
    () => buildQuickPrompts(languages, briefing),
    [languages, briefing],
  );

  if (isLoading && !embeddingStatus) {
    return (
      <section
        aria-label="Loading Ask AI"
        className="project-overview-hero project-overview-ai space-y-4 p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <Skeleton className="h-11 w-full rounded-[var(--gv-radius-md)]" />
        <div className="project-overview-prompts">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton
              key={i}
              className="h-9 w-full rounded-[var(--gv-radius-md)]"
            />
          ))}
        </div>
      </section>
    );
  }

  const embedded = Math.max(0, indexedFileCount ?? 0);
  const isTerminalIndexed =
    embeddingStatus === "completed" || embeddingStatus === "partial";
  const skipped = isTerminalIndexed
    ? Math.max((totalFileCount ?? 0) - embedded, 0)
    : 0;
  const repoTotal = Math.max(totalFiles ?? 0, totalFileCount ?? 0, embedded);
  const unconsidered = isTerminalIndexed
    ? Math.max(repoTotal - Math.max(totalFileCount ?? 0, embedded), 0)
    : Math.max(repoTotal - embedded, 0);
  const health = describeIndexHealth(embeddingStatus, {
    embedded,
    skipped,
    unconsidered,
  });
  const canAsk = isSearchableIndexingStatus(embeddingStatus ?? "");
  const outOfCredits =
    creditsRemaining !== null && creditsRemaining < CHAT_TURN_COST;
  const composerDisabled = !canAsk || Boolean(isAskingAI) || outOfCredits;
  const creditText = `${CHAT_TURN_COST} ${CHAT_TURN_COST === 1 ? "credit" : "credits"} / turn`;

  const submitPrompt = (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || composerDisabled) return;
    if (onAskAIWithPrompt) onAskAIWithPrompt(trimmed);
    else onAskAI?.();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitPrompt(question);
  };

  return (
    <section
      aria-labelledby="ask-repo-heading"
      className="project-overview-hero project-overview-ai min-w-0 space-y-4 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="project-overview-ai-icon inline-flex shrink-0 items-center justify-center">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <h2
            id="ask-repo-heading"
            className="text-foreground text-base font-semibold tracking-tight sm:text-[17px]"
          >
            Ask this repository
          </h2>
        </div>
        <span className="border-border bg-[var(--ws-surface-inset)] text-muted-foreground rounded-full border px-2.5 py-1 font-mono text-[11px] tabular-nums">
          {outOfCredits
            ? "0 credits remaining"
            : creditsRemaining !== null
              ? `${creditText} · ${creditsRemaining} left`
              : creditText}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="overview-ask-input" className="sr-only">
          Ask a question about this repository
        </label>
        <input
          id="overview-ask-input"
          type="text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={composerDisabled}
          placeholder={
            !canAsk
              ? "Available once repository indexing completes…"
              : outOfCredits
                ? "No AI credits remaining"
                : "Ask how a contract, module, or flow works…"
          }
          className="border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:border-[var(--ws-accent-border)] focus-visible:ring-ring h-11 min-w-0 flex-1 rounded-[var(--gv-radius-md)] border px-3.5 text-sm transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
        />
        <Button
          type="submit"
          size="sm"
          disabled={composerDisabled || question.trim().length === 0}
          className="h-11 shrink-0 rounded-[var(--gv-radius-md)] px-4 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none"
        >
          {isAskingAI ? (
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <ArrowUp className="size-3.5" aria-hidden="true" />
          )}
          <span>{isAskingAI ? "Opening…" : "Ask"}</span>
        </Button>
      </form>

      {outOfCredits && canAsk && (
        <p role="status" className="text-gv-amber text-xs">
          You have no AI credits remaining. Each chat turn costs{" "}
          {CHAT_TURN_COST} {CHAT_TURN_COST === 1 ? "credit" : "credits"}.
        </p>
      )}

      {!canAsk && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <p
            className={cn(
              "min-w-0",
              embeddingStatus === "failed"
                ? "text-gv-ember"
                : "text-muted-foreground",
            )}
          >
            {embeddingStatus === "failed" && embeddingError
              ? embeddingError
              : health.headline}
          </p>
          <div className="flex items-center gap-2">
            {embeddingStatus === "failed" && onSync && (
              <Button
                variant="outline"
                size="sm"
                onClick={onSync}
                disabled={isSyncing}
                className="h-7 rounded-[var(--gv-radius-md)] text-xs"
              >
                {isSyncing ? (
                  <Loader2
                    className="size-3 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw className="size-3" aria-hidden="true" />
                )}
                {isSyncing ? "Queueing…" : "Retry file sync"}
              </Button>
            )}
            {embeddingStatus !== "failed" && onNavigate && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigate("files")}
                className="h-7 rounded-[var(--gv-radius-md)] text-xs"
              >
                Browse files
              </Button>
            )}
          </div>
        </div>
      )}

      <div
        role="group"
        aria-label="Suggested questions"
        className="project-overview-prompts"
      >
        {quickPrompts.map(({ label, prompt, Icon }) => (
          <button
            key={prompt}
            type="button"
            disabled={composerDisabled}
            onClick={() => submitPrompt(prompt)}
            title={canAsk ? prompt : undefined}
            className="group border-border bg-[var(--ws-surface-inset)] text-foreground focus-visible:ring-ring flex min-h-9 min-w-0 items-center gap-2 rounded-[var(--gv-radius-md)] border px-3 py-2 text-left text-xs font-medium transition-colors duration-150 hover:border-[var(--ws-accent-border)] hover:text-[var(--ws-accent-text)] focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-55 motion-reduce:transition-none"
          >
            <Icon
              className="size-3.5 shrink-0 text-[var(--ws-accent-text)]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <ArrowUpRight
              className="hidden size-3 shrink-0 text-[var(--ws-subtle)] transition-colors duration-150 group-hover:text-[var(--ws-accent-text)] sm:block"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </section>
  );
}

export { AiIntelligenceStrip, buildQuickPrompts };
export default memo(AiIntelligenceStrip);
