/**
 * Code Viewer — recently viewed files.
 *
 * A real tablist with one tab stop: arrows move between tabs and select the
 * focused one, while only the active tab exposes its close control. Closing
 * never empties the viewer on its own; the orchestrator selects a neighbour.
 */

import { memo, useRef, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export interface ViewerTab {
  path: string;
  name: string;
  parent?: string;
}

interface ViewerTabStripProps {
  tabs: ViewerTab[];
  activePath: string | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
}

function ViewerTabStrip({ tabs, activePath, onSelect, onClose }: ViewerTabStripProps) {
  const tabRefs = useRef<Array<HTMLDivElement | null>>([]);

  if (tabs.length === 0) return null;

  const focusTab = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    const tab = tabs[next];
    tabRefs.current[next]?.focus();
    if (tab) onSelect(tab.path);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        focusTab(index + 1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        focusTab(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusTab(0);
        break;
      case "End":
        event.preventDefault();
        focusTab(tabs.length - 1);
        break;
      case "Enter":
      case " ": {
        const tab = tabs[index];
        if (tab) {
          event.preventDefault();
          onSelect(tab.path);
        }
        break;
      }
      default:
        break;
    }
  };

  return (
    <div
      role="tablist"
      aria-label="Recently viewed files"
      className="border-border/60 bg-card flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1.5"
    >
      <AnimatePresence initial={false}>
        {tabs.map((tab, index) => {
          const isActive = tab.path === activePath;
          return (
            <motion.div
              key={tab.path}
              layout
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: "auto" }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              className={cn(
                "flex max-w-52 shrink-0 items-center overflow-hidden rounded-md transition-colors duration-150",
                isActive
                  ? "bg-accent text-foreground shadow-[inset_0_-2px_0_var(--primary)]"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              <div
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                title={tab.path}
                onClick={() => onSelect(tab.path)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={cn(
                  "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 text-xs whitespace-nowrap outline-none",
                  "focus-visible:ring-ring/70 focus-visible:ring-1 focus-visible:ring-inset",
                  isActive ? "pl-2.5 pr-1 font-medium" : "px-2.5",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{tab.name}</span>
                {tab.parent && (
                  <span className="hidden max-w-20 truncate opacity-65 xl:inline">
                    {tab.parent}
                  </span>
                )}
              </div>
              {isActive && (
                <button
                  type="button"
                  aria-label={`Close ${tab.name} tab`}
                  onClick={() => onClose(tab.path)}
                  className="hover:bg-foreground/15 mr-1 shrink-0 cursor-pointer rounded p-0.5 transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default memo(ViewerTabStrip);
