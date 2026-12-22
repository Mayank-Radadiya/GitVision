/**
 * =============================================================================
 * SIDEBAR LOGO COMPONENT
 * =============================================================================
 *
 * Displays the GitVision brand logo with animated text and unified
 * collapse/expand toggle control.
 *
 * @module Sidebar/components/SidebarLogo
 */

"use client";

import Link from "next/link";
import Image from "next/image";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { FADE_TRANSITION } from "../sidebar.constants";
import { SidebarTooltip } from "./SidebarTooltip";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface SidebarLogoProps {
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
  /** Callback to toggle sidebar state */
  onToggle: () => void;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * Sidebar header with original GitVision logo mark and collapse/expand toggle
 */
export function SidebarLogo({ isCollapsed, onToggle }: SidebarLogoProps) {
  return (
    <div
      className={cn(
        "border-sidebar-border flex shrink-0 border-b",
        isCollapsed
          ? "flex-col items-center gap-2.5 px-2 py-3"
          : "h-15 items-center justify-between px-3.5",
      )}
    >
      {/* Brand Link */}
      <SidebarTooltip label="GitVision" enabled={isCollapsed}>
        <Link
          href="/"
          aria-label="GitVision home"
          className={cn(
            "group focus-visible:ring-ring flex items-center gap-3 rounded-xl py-0.5 pr-1.5 pl-0.5 transition-all duration-200 focus-visible:ring-2 focus-visible:outline-none active:scale-[0.98] motion-reduce:transform-none",
            isCollapsed && "justify-center px-0.5",
          )}
        >
          {/* Original Logo Icon Container */}
          <div className="from-primary/20 via-primary/10 ring-primary/20 group-hover:ring-primary/40 group-hover:shadow-primary/10 relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br to-transparent ring-1 transition-all duration-300 group-hover:shadow-lg">
            <div className="from-primary/5 absolute inset-0 rounded-xl bg-linear-to-br to-transparent" />
            <Image
              src="/Github.svg"
              alt="GitVision Logo"
              width={24}
              height={24}
              className="relative z-10 transition-transform duration-300 group-hover:scale-110 motion-reduce:transform-none"
            />
          </div>

          {/* Original Brand Text */}
          <AnimatePresence mode="wait" initial={false}>
            {!isCollapsed && (
              <motion.span
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={FADE_TRANSITION}
                className="from-foreground to-foreground/70 bg-linear-to-r bg-clip-text text-lg font-bold tracking-tight whitespace-nowrap text-transparent select-none"
              >
                Git<span className="text-primary">Vision</span>
              </motion.span>
            )}
          </AnimatePresence>
        </Link>
      </SidebarTooltip>

      {/* Collapse / Expand Toggle - Desktop Only */}
      <SidebarTooltip
        label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        shortcut="⌘B"
        side="right"
      >
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggle}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isCollapsed}
          className={cn(
            "group/toggle text-muted-foreground hover:bg-sidebar-accent hover:text-foreground hidden h-8 w-8 shrink-0 rounded-lg transition-all duration-150 active:scale-[0.94] motion-reduce:transform-none md:flex",
            isCollapsed && "h-7 w-9",
          )}
        >
          {isCollapsed ? (
            <PanelLeftOpen
              className="h-4.5 w-4.5 transition-transform duration-200 group-hover/toggle:translate-x-0.5 motion-reduce:transform-none"
              aria-hidden="true"
            />
          ) : (
            <PanelLeftClose
              className="h-4.5 w-4.5 transition-transform duration-200 group-hover/toggle:-translate-x-0.5 motion-reduce:transform-none"
              aria-hidden="true"
            />
          )}
        </Button>
      </SidebarTooltip>
    </div>
  );
}
