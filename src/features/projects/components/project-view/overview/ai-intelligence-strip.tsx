"use client";

import { memo, useMemo, useState, type FormEvent } from "react";
import {
  ArrowUp,
  FileCode2,
  GitBranch,
  Layers,
  Loader2,
  ShieldAlert,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { LanguageEntry, RepoBriefing } from "@/db/schema";
import { CHAT_TURN_COST } from "@/src/lib/credits-constants";

import { formatCount } from "@/shared/lib/format";
import { Button } from "@/shared/components/ui/button";

import type { OverviewSections } from "@/features/projects/types/overview.types";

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
    if (
      !promptKey ||
      seen.has(promptKey) ||
      seen.has(`label:${labelKey}`) ||
      prompts.length >= 4
    ) {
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
  coverage: OverviewSections["coverage"];
  unavailable?: boolean;
  embeddingProgress?: number | null;

  languages: LanguageEntry[];
  briefing?: RepoBriefing | null;
  creditsRemaining?: number | null;
  onAskAIWithPrompt?: (prompt: string) => void;
  isAskingAI?: boolean;
  isSyncing?: boolean;
  onSync?: () => void;
}

function AiIntelligenceStrip({
  coverage,
  unavailable,
  embeddingProgress,
  languages,
  briefing,
  creditsRemaining,
  onAskAIWithPrompt,
  isAskingAI,
  isSyncing,
  onSync,
}: AiIntelligenceStripProps) {
  const [question, setQuestion] = useState("");
  const prompts = useMemo(
    () => buildQuickPrompts(languages, briefing),
    [languages, briefing],
  );
  const canAsk = coverage.canAskAI && !unavailable;
  const out = creditsRemaining != null && creditsRemaining < CHAT_TURN_COST;
  const disabled = !canAsk || out || isAskingAI || isSyncing;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!disabled && question.trim()) onAskAIWithPrompt?.(question.trim());
  }
  const state = coverage.state;
  const failed = state === "error";
  return (
    <section
      className="project-overview-ai project-overview-panel"
      aria-label="AI index"
    >
      <div className="overview-index">
        <Sparkles aria-hidden="true" size={18} />
        <h2>AI index</h2>
        <div className="overview-coverage">
          {coverage.eligibleFiles > 0 ? (
            <>
              <progress
                value={coverage.indexedFiles}
                max={coverage.eligibleFiles}
                aria-label="File coverage"
                data-ready={state === "ready" && !isSyncing && !unavailable}
              />
              <span>
                {formatCount(coverage.indexedFiles)} /{" "}
                {formatCount(coverage.eligibleFiles)} eligible{" "}
                {coverage.eligibleFiles === 1 ? "file" : "files"} indexed
              </span>
            </>
          ) : (
            <span>No eligible files stored</span>
          )}
          {state === "indexing" && embeddingProgress != null && (
            <span>Indexing {embeddingProgress}%</span>
          )}
          {coverage.latestIndexedAt && (
            <time
              dateTime={coverage.latestIndexedAt}
              title={new Date(coverage.latestIndexedAt).toUTCString()}
            >
              Last indexed{" "}
              {new Date(coverage.latestIndexedAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              })}
            </time>
          )}
        </div>
        <form onSubmit={submit}>
          <input
            aria-label="Ask a question about this repository"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={disabled}
            placeholder={
              !canAsk
                ? "Available once repository indexing completes…"
                : out
                  ? "No AI credits remaining"
                  : "Ask about this repository…"
            }
          />
          <Button
            type="submit"
            aria-label="Ask"
            variant="ghost"
            disabled={disabled || !question.trim()}
            size="icon"
            className="size-7"
          >
            {isAskingAI ? (
              <Loader2 className="size-4 motion-safe:animate-spin" />
            ) : (
              <ArrowUp className="size-4" />
            )}
          </Button>
        </form>
      </div>
      <div
        className="project-overview-prompts"
        role="group"
        aria-label="Suggested questions"
      >
        {prompts.map(({ label, prompt, Icon }) => (
          <button
            key={prompt}
            type="button"
            title={prompt}
            disabled={disabled}
            onClick={() => onAskAIWithPrompt?.(prompt)}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
        <span>
          {out ? "0 credits remaining" : `${CHAT_TURN_COST} credit / turn`}
        </span>
      </div>
      {(failed || state === "needs-sync" || state === "partial") && (
        <div role="status" className="overview-warning" data-error={failed}>
          {failed
            ? "File sync or indexing failed."
            : state === "partial"
              ? "Answers use only the indexed files."
              : "A current, complete index could not be verified."}
          {onSync && state !== "partial" && (
            <button
              type="button"
              className="overview-link"
              onClick={onSync}
              disabled={isSyncing}
            >
              {failed ? "Retry file sync" : "Sync files"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
export { AiIntelligenceStrip, buildQuickPrompts };
export default memo(AiIntelligenceStrip);
