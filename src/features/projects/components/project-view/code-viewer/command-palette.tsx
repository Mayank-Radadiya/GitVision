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
import IndexDot from "./index-dot";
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
}

const ACTION_DEFINITIONS = [
  { id: "toggle", label: "Toggle Ask & Outline", keywords: "ask outline panel toggle insights" },
  { id: "ask", label: "Ask about this file", keywords: "ask chat about this file explain" },
  { id: "copy-path", label: "Copy file path", keywords: "copy path file path clipboard" },
  { id: "copy-link", label: "Copy link to this file", keywords: "copy link share url" },
  { id: "shortcuts", label: "Keyboard shortcuts", keywords: "keyboard shortcuts help keys" },
] as const;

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
}: CommandPaletteProps) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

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
    return ACTION_DEFINITIONS.filter((action) => {
      if (action.id === "ask" && !canAsk) return false;
      if (!q) return true;
      return (
        action.label.toLowerCase().includes(q) ||
        action.keywords.toLowerCase().includes(q)
      );
    });
  }, [canAsk, deferredSearch]);

  const runAction = (id: (typeof ACTION_DEFINITIONS)[number]["id"]) => {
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
            {matchedFiles.map((file) => (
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
                {typeof file.lines === "number" && file.lines > 0 && (
                  <span className="text-muted-foreground ms-auto shrink-0 font-mono text-[10px] tabular-nums">
                    {formatCount(file.lines)}
                  </span>
                )}
              </CommandItem>
            ))}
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
