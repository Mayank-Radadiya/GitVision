"use client";

/**
 * Code Viewer — shortcut sheet.
 *
 * The palette is discoverable because it is triggered by the shortcut everyone
 * already knows. These bindings are not, and several of them are invisible
 * affordances (`j`/`k`, `t`) that a reader would never guess. This sheet is the
 * only place they are documented, which is why it is reachable from the
 * overflow menu and from `?`, not just from memory.
 */

import { memo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { CommandShortcut } from "@/shared/components/ui/command";
interface ShortcutSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ShortcutRow {
  keys: string[];
  label: string;
  /** `"chord"` renders `+` between simultaneous keys; `"list"` separates alternatives. */
  separator?: "chord" | "list";
}

const SECTIONS: { title: string; rows: ShortcutRow[] }[] = [
  {
    title: "Viewer",
    rows: [
      { keys: ["⌘", "P"], label: "Quick open file", separator: "chord" },
      { keys: ["/"], label: "Search file tree" },
      { keys: ["T"], label: "Toggle Ask & Outline panel" },
      { keys: ["⌘", "B"], label: "Toggle file explorer", separator: "chord" },
      { keys: ["?"], label: "Keyboard shortcuts" },
      { keys: ["Esc"], label: "Close" },
    ],
  },
  {
    title: "In the file tree",
    rows: [
      { keys: ["j", "↓"], label: "Next row", separator: "list" },
      { keys: ["k", "↑"], label: "Previous row", separator: "list" },
      { keys: ["→"], label: "Expand folder / enter" },
      { keys: ["←"], label: "Collapse / go to parent" },
      { keys: ["↵", "Space"], label: "Open file / toggle folder", separator: "list" },
      { keys: ["g", "Home"], label: "First row", separator: "list" },
      { keys: ["G", "End"], label: "Last row", separator: "list" },
    ],
  },
];

function ShortcutSheet({ open, onOpenChange }: ShortcutSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Everything here is also reachable from the command palette.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h3 className="text-muted-foreground mb-1.5 text-[10px] font-semibold tracking-wide uppercase">
                {section.title}
              </h3>
              <dl className="space-y-1.5">
                {section.rows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-4"
                  >
                    <dt className="text-foreground text-xs">{row.label}</dt>
                    <dd className="flex shrink-0 items-center gap-1">
                      {row.keys.map((key, index) => (
                        <span key={`${key}-${index}`} className="flex items-center gap-1">
                          {index > 0 && (
                            <span className="text-muted-foreground/60 text-[10px]">
                              {row.separator === "chord" ? "+" : "/"}
                            </span>
                          )}
                          <kbd className="border-border/70 bg-muted/60 text-foreground/85 rounded border px-1.5 py-0.5 font-mono text-[10px]">
                            {key}
                          </kbd>
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default memo(ShortcutSheet);
export { CommandShortcut };
