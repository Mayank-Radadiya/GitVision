"use client";

/**
 * Code Viewer — file actions.
 *
 * Everything that is worth doing to a file but not worth a permanent button.
 * The old panel put this behind a hand-rolled `role="menu"` div that also held
 * the eight-item theme picker, which meant the one high-value action ("ask
 * about this file") shared a slot with low-value chrome, and the whole popup
 * had to re-implement outside-click, Escape, and focus handling that
 * `ui/dropdown-menu.tsx` already provides.
 *
 * This is that primitive, plus one rule about what belongs in it: **only
 * actions that operate on the current file.** Viewer-level controls (insights,
 * palette) live in the command bar, not here.
 */

import { memo } from "react";
import {
  Copy,
  Keyboard,
  Link2,
  MessageSquare,
  MoreHorizontal,
  Palette,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import type { FileIndexState } from "@/src/lib/file-index-state";
import { CODE_THEMES } from "./utils";

interface FileActionsProps {
  filePath: string;
  projectId: string;
  /** Full file body — copied verbatim. */
  content: string;
  indexState: FileIndexState;
  /** Null when asking is allowed; otherwise the reason to show instead. */
  askDisabledReason: string | null;
  isAskPending: boolean;
  onAsk: () => void;
  theme: string;
  onSelectTheme: (themeId: string) => void;
  onShowShortcuts: () => void;
}

/** Clipboard writes fail on insecure origins; a dead button is worse. */
async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function FileActions({
  filePath,
  projectId,
  content,
  askDisabledReason,
  isAskPending,
  onAsk,
  theme,
  onSelectTheme,
  onShowShortcuts,
}: FileActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="File actions"
        title="More actions"
        className={cn(
          "text-muted-foreground hover:text-foreground hover:bg-accent",
          "flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors outline-none",
          "focus-visible:ring-ring/70 focus-visible:ring-1",
          "data-[state=open]:bg-accent data-[state=open]:text-foreground",
        )}
      >
        <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuItem
            onSelect={() => {
              void copyText(content).then((ok) =>
                ok
                  ? toast.success("File contents copied")
                  : toast.error("Could not copy to clipboard"),
              );
            }}
          >
            <Copy aria-hidden="true" />
            Copy file contents
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={() => {
              void copyText(filePath).then((ok) =>
                ok
                  ? toast.success("Path copied")
                  : toast.error("Could not copy path"),
              );
            }}
          >
            <Copy aria-hidden="true" />
            Copy path
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={() => {
              // The link is the shareable unit: it carries the deep-link
              // params the viewer itself reads on arrival.
              const url = `${window.location.origin}/code-viewer/${projectId}?file=${encodeURIComponent(filePath)}`;
              void copyText(url).then((ok) =>
                ok
                  ? toast.success("Link copied")
                  : toast.error("Could not copy link"),
              );
            }}
          >
            <Link2 aria-hidden="true" />
            Copy link to this file
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem
            disabled={askDisabledReason !== null || isAskPending}
            onSelect={onAsk}
          >
            <MessageSquare aria-hidden="true" />
            <span className="min-w-0">
              {isAskPending ? "Opening chat…" : "Ask about this file"}
              {askDisabledReason !== null && (
                <span className="text-muted-foreground block text-[11px]">
                  {askDisabledReason}
                </span>
              )}
            </span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Palette aria-hidden="true" />
            Syntax theme
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52">
            <DropdownMenuRadioGroup
              value={theme}
              onValueChange={onSelectTheme}
            >
              {CODE_THEMES.map((option) => (
                <DropdownMenuRadioItem key={option.id} value={option.id}>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2.5 shrink-0 rounded-full ring-1",
                      option.type === "light"
                        ? "bg-white ring-slate-300"
                        : "bg-slate-700 ring-slate-500",
                    )}
                  />
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuItem onSelect={onShowShortcuts}>
          <Keyboard aria-hidden="true" />
          Keyboard shortcuts
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default memo(FileActions);
