"use client";

import { memo, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import type { ProjectTab } from "@/features/projects/types/project.types";
import { PROJECT_SECTIONS } from "../workspace-navigation";
import { cn } from "@/shared/lib/utils";

export const tabId = (id: string) => `project-tab-${id}`;
export const tabPanelId = (id: string) => `project-panel-${id}`;

interface SectionRailProps {
  activeTab: ProjectTab;
  onTabChange: (tab: ProjectTab) => void;
  counts?: Partial<Record<ProjectTab, number>>;
}

function SectionRail({
  activeTab,
  onTabChange,
  counts = {},
}: SectionRailProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = rail.current;
    if (!node) return;
    const update = () => {
      node.dataset.left = String(node.scrollLeft > 1);
      node.dataset.right = String(
        node.scrollWidth - node.clientWidth - node.scrollLeft > 1,
      );
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(node);
    for (const child of node.children) observer?.observe(child);
    return () => {
      node.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);
  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const current = PROJECT_SECTIONS.findIndex(
      (section) => section.id === activeTab,
    );
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = (current + 1) % PROJECT_SECTIONS.length;
        break;
      case "ArrowLeft":
        next =
          (current - 1 + PROJECT_SECTIONS.length) % PROJECT_SECTIONS.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = PROJECT_SECTIONS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    onTabChange(PROJECT_SECTIONS[next]!.id);
    refs.current[next]?.focus();
    refs.current[next]?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
  };

  return (
    <nav
      aria-label="Project sections"
      className="project-navigation border-border bg-background sticky top-0 z-20 shrink-0 border-b"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="project-rail-edges">
          <div
            ref={rail}
            role="tablist"
            aria-orientation="horizontal"
            aria-label="Project sections"
            className={cn(
              "flex scrollbar-none gap-0.5 overflow-x-auto sm:gap-1.5",
              activeTab === "overview" && "project-overview-tabs",
            )}
          >
            {PROJECT_SECTIONS.map((section, index) => {
              const active = activeTab === section.id;
              const count = counts[section.id];
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  ref={(node) => {
                    refs.current[index] = node;
                  }}
                  id={tabId(section.id)}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  aria-controls={tabPanelId(section.id)}
                  tabIndex={active ? 0 : -1}
                  title={
                    section.id === "settings"
                      ? "Project settings — rename, connection, and danger zone"
                      : undefined
                  }
                  onKeyDown={onKeyDown}
                  onClick={() => onTabChange(section.id)}
                  className={cn(
                    "group relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium transition-colors duration-150",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-3.5 transition-colors duration-150",
                      active
                        ? "text-[var(--ws-accent-text)]"
                        : "group-hover:text-muted-foreground text-[var(--ws-subtle)]",
                    )}
                    aria-hidden="true"
                  />
                  {section.label}
                  {count !== undefined && count > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-px font-mono text-[10px] leading-4 tabular-nums transition-colors duration-150",
                        active
                          ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)]"
                          : "text-muted-foreground bg-[var(--ws-surface-inset)]",
                      )}
                      aria-label={`${count} ${section.id === "files" ? "files" : "open"}`}
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="project-tab-indicator"
                      className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[var(--ws-accent-text)]"
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </nav>
  );
}

export { SectionRail };
export default memo(SectionRail);
