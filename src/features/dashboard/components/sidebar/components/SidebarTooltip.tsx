"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/shared/lib/utils";

interface SidebarTooltipProps
  extends React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger> {
  label: React.ReactNode;
  shortcut?: string;
  side?: "top" | "right" | "bottom" | "left";
  sideOffset?: number;
  enabled?: boolean;
  children: React.ReactElement;
}

/**
 * Lightweight, high-contrast tooltip for collapsed sidebar items and actions.
 * Expects a parent TooltipPrimitive.Provider in SidebarContent so hover-skip
 * works smoothly across items. Any forwarded props (such as Clerk's onClick
 * from SignOutButton) are merged onto the child via Trigger `asChild`.
 */
export function SidebarTooltip({
  label,
  shortcut,
  side = "right",
  sideOffset = 10,
  enabled = true,
  children,
  ...triggerProps
}: SidebarTooltipProps) {
  if (!enabled) {
    return React.cloneElement(children, triggerProps);
  }

  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild {...triggerProps}>
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={sideOffset}
          className={cn(
            "bg-popover/95 text-popover-foreground border-border/80 z-50 flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md",
            "dark:border-white/10 dark:bg-[#181a22]/95 dark:text-zinc-100",
            "animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
            "data-[side=right]:slide-in-from-left-1.5 data-[side=left]:slide-in-from-right-1.5 data-[side=top]:slide-in-from-bottom-1.5 data-[side=bottom]:slide-in-from-top-1.5",
            "motion-reduce:animate-none",
          )}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="bg-muted/80 text-muted-foreground border-border/70 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-400">
              {shortcut}
            </kbd>
          )}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
