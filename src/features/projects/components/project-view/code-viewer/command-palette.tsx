"use client";

/**
 * Code Viewer — command palette.
 *
 * Uses `filterViewerFiles` with a hard visible cap (`MAX_PALETTE_RESULTS`) and
 * `shouldFilter={false}` so cmdk never tries to score/mount thousands of DOM
 * items simultaneously on large repositories.
 */

import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/shared/components/ui/command";
import { formatCount } from "@/shared/lib/format";
import { describeAskContext, type AskLineRange } from "./ask-context";
import IndexDot, { indexStateLabel } from "./index-dot";
import { filterViewerFiles, type FileEntry } from "./utils";

const MAX_PALETTE_RESULTS = 100;

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  files: readonly FileEntry[];
  /** Project embedding status; the dot tooltip needs it to be truthful. */
  indexStatus: string;
  onSelectFile: (path: string) => void;
  onToggleInsights: () => void;
  onCopyPath: () => void;
  onCopyLink: () => void;
  onAsk: () => void;
  onShowShortcuts: () => void;
  /** Asking is unavailable while the file has no index; hide it then. */
  canAsk: boolean;
  /** Active file path for context-aware Ask action label. */
  activeFilePath?: string | null;
  /** Selected line range for context-aware Ask action label. */
  selectedRange?: AskLineRange | null;
}

type ActionId = "toggle" | "ask" | "copy-path" | "copy-link" | "shortcuts";

interface ActionDefinition {
  id: ActionId;
  label: string;
  keywords: string;
}

function CommandPalette({
  open,
  onOpenChange,
  files,
  indexStatus,
  onSelectFile,
  onToggleInsights,
  onCopyPath,
  onCopyLink,
  onAsk,
  onShowShortcuts,
  canAsk,
  activeFilePath = null,
  selectedRange = null,
}: CommandPaletteProps) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  const askContext = useMemo(
    () => describeAskContext(activeFilePath, selectedRange),
    [activeFilePath, selectedRange],
  );

  const actions = useMemo<readonly ActionDefinition[]>(
    () => [
      { id: "toggle", label: "Toggle Ask & Outline", keywords: "ask outline panel toggle insights" },
      { id: "ask", label: askContext.commandLabel, keywords: "ask chat about explain repository file selection" },
      { id: "copy-path", label: "Copy file path", keywords: "copy path file path clipboard" },
      { id: "copy-link", label: "Copy link to this file", keywords: "copy link share url" },
      { id: "shortcuts", label: "Keyboard shortcuts", keywords: "keyboard shortcuts help keys" },
    ],
    [askContext.commandLabel],
  );

  const { matchedFiles, totalMatches } = useMemo(() => {
    const trimmed = deferredSearch.trim();
    const hits = trimmed
      ? filterViewerFiles(files, trimmed)
      : [...files].sort((a, b) => a.path.localeCompare(b.path));
    return {
      matchedFiles: hits.slice(0, MAX_PALETTE_RESULTS),
      totalMatches: hits.length,
    };
  }, [deferredSearch, files]);

  const visibleActions = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return actions.filter((action) => {
      if (action.id === "ask" && !canAsk) return false;
      if ((action.id === "copy-path" || action.id === "copy-link") && !activeFilePath) return false;
      if (!q) return true;
      return (
        action.label.toLowerCase().includes(q) ||
        action.keywords.toLowerCase().includes(q)
      );
    });
  }, [actions, activeFilePath, canAsk, deferredSearch]);

  const runAction = (id: ActionId) => {
    switch (id) {
      case "toggle":
        onToggleInsights();
        break;
      case "ask":
        onAsk();
        break;
      case "copy-path":
        onCopyPath();
        break;
      case "copy-link":
        onCopyLink();
        break;
      case "shortcuts":
        onShowShortcuts();
        break;
    }
    onOpenChange(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      shouldFilter={false}
      title="Command palette"
      description="Jump to a file or run a viewer action"
      className="max-w-2xl"
    >
      <CommandInput
        value={search}
        onValueChange={setSearch}
        placeholder="Search files by path, or type an action…"
      />
      <CommandList>
        {matchedFiles.length === 0 && visibleActions.length === 0 && (
          <CommandEmpty>No files or actions match that query.</CommandEmpty>
        )}

        {matchedFiles.length > 0 && (
          <CommandGroup
            heading={
              totalMatches > MAX_PALETTE_RESULTS
                ? `Files (showing ${MAX_PALETTE_RESULTS} of ${formatCount(totalMatches)})`
                : "Files"
            }
          >
            {matchedFiles.map((file) => {
              const statusLabel = indexStateLabel(
                file.indexState ?? "unresolved",
                indexStatus,
              );
              const lines = typeof file.lines === "number" && file.lines > 0 ? file.lines : null;
              const linesLabel =
                lines !== null
                  ? `${formatCount(lines)} ${lines === 1 ? "line" : "lines"}`
                  : null;
              return (
                <CommandItem
                  key={file.path}
                  value={file.path}
                  onSelect={() => {
                    onSelectFile(file.path);
                    onOpenChange(false);
                  }}
                  className="font-mono text-xs"
                >
                  <IndexDot
                    state={file.indexState ?? "unresolved"}
                    status={indexStatus}
                    dimmed
                    className="me-1.5"
                  />
                  <span className="truncate">{file.path}</span>
                  <span className="ms-auto flex shrink-0 items-center gap-2 pl-2">
                    {statusLabel && (
                      <span className="text-muted-foreground font-sans text-[10px]">
                        {statusLabel}
                      </span>
                    )}
                    {lines !== null && linesLabel && (
                      <span
                        className="text-muted-foreground font-mono text-[10px] tabular-nums"
                        aria-label={linesLabel}
                        title={linesLabel}
                      >
                        {formatCount(lines)}L
                      </span>
                    )}
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {matchedFiles.length > 0 && visibleActions.length > 0 && (
          <CommandSeparator />
        )}

        {visibleActions.length > 0 && (
          <CommandGroup heading="Actions">
            {visibleActions.map((action) => (
              <CommandItem
                key={action.id}
                value={action.label}
                onSelect={() => runAction(action.id)}
              >
                {action.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

export default memo(CommandPalette);
