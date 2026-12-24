/**
 * Code Viewer — explicit Ask context descriptor.
 *
 * Single source of truth for the active Ask scope across the right-hand
 * Ask & Outline panel (context pill, intro copy, composer placeholder,
 * suggested prompts) and the command palette action label.
 */

export interface AskLineRange {
  start: number;
  end: number;
}

export interface AskSuggestion {
  label: string;
  prompt: string;
}

export type AskScope = "repo" | "file" | "selection";

export interface AskContextDescription {
  scope: AskScope;
  /** Human-readable active scope label: "This repository", "Vault.sol", or "Vault.sol:L10–L25". */
  label: string;
  /** File basename when a file is open, otherwise null. */
  fileName: string | null;
  /** Compact line range label ("L10" or "L10–L25") when lines are selected. */
  rangeLabel: string | null;
  /** Composer placeholder aligned with the active scope. */
  placeholder: string;
  /** Dynamic command palette label aligned with the active scope. */
  commandLabel: string;
  /** Context-appropriate starter questions. */
  suggestions: AskSuggestion[];
}

export function formatLineRange(range: AskLineRange | null): string | null {
  if (!range) return null;
  return range.start === range.end
    ? `L${range.start}`
    : `L${range.start}–L${range.end}`;
}

export function describeAskContext(
  activeFilePath: string | null,
  selectedRange: AskLineRange | null,
): AskContextDescription {
  if (!activeFilePath) {
    return {
      scope: "repo",
      label: "This repository",
      fileName: null,
      rangeLabel: null,
      placeholder: "Ask about this repository…",
      commandLabel: "Ask about this repository",
      suggestions: [
        {
          label: "What does this repository do?",
          prompt:
            "What does this repository do? Summarize its purpose, main modules, and entry points with file and line citations.",
        },
        {
          label: "Map the main modules and flow",
          prompt:
            "Map the main modules, contracts, or components and explain how data flows between them.",
        },
        {
          label: "Highlight potential risks",
          prompt:
            "Find potential risks in this repository. Treat these as AI suggestions to verify against the code, with exact file and line citations.",
        },
      ],
    };
  }

  const fileName = activeFilePath.split("/").pop() ?? activeFilePath;
  const rangeLabel = formatLineRange(selectedRange);

  if (selectedRange && rangeLabel) {
    const rangeWords =
      selectedRange.start === selectedRange.end
        ? `line ${selectedRange.start}`
        : `lines ${selectedRange.start}-${selectedRange.end}`;
    return {
      scope: "selection",
      label: `${fileName}:${rangeLabel}`,
      fileName,
      rangeLabel,
      placeholder: `Ask about ${fileName}:${rangeLabel}…`,
      commandLabel: `Ask about ${fileName}:${rangeLabel}`,
      suggestions: [
        {
          label: `Explain ${rangeLabel}`,
          prompt: `Explain ${rangeWords} of ${activeFilePath}.`,
        },
        {
          label: `Find risks in ${rangeLabel}`,
          prompt: `Find potential risks in ${activeFilePath} (${rangeWords}). Treat these as AI suggestions to verify against the code: highlight bugs, edge cases, security issues, or unsafe assumptions with exact file and line citations.`,
        },
        {
          label: "Trace callers & dependencies",
          prompt: `Trace what calls or depends on ${activeFilePath} (${rangeWords}) across the repository.`,
        },
      ],
    };
  }

  return {
    scope: "file",
    label: fileName,
    fileName,
    rangeLabel: null,
    placeholder: `Ask about ${fileName}…`,
    commandLabel: `Ask about ${fileName}`,
    suggestions: [
      {
        label: `Explain ${fileName}`,
        prompt: `Explain what ${activeFilePath} does and its key functions.`,
      },
      {
        label: `Find risks in ${fileName}`,
        prompt: `Find potential risks in ${activeFilePath}. Treat these as AI suggestions to verify against the code: highlight bugs, edge cases, security issues, or unsafe assumptions with exact file and line citations.`,
      },
      {
        label: `How ${fileName} connects to the repo`,
        prompt: `How does ${activeFilePath} connect to the rest of the repository?`,
      },
    ],
  };
}
