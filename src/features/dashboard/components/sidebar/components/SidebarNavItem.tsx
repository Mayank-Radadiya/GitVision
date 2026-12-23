/**
 * =============================================================================
 * SIDEBAR NAVIGATION ITEM COMPONENT
 * =============================================================================
 *
 * Individual navigation link with an animated active indicator, responsive
 * hover micro-interactions, and larger, legible typography/icons.
 *
 * @module Sidebar/components/SidebarNavItem
 */

"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { cn } from "@/shared/lib/utils";
import {
  NavItem,
  ACTIVE_INDICATOR_SPRING,
  FADE_TRANSITION,
} from "../sidebar.constants";
import { SidebarTooltip } from "./SidebarTooltip";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface SidebarNavItemProps {
  /** Navigation item configuration */
  item: NavItem;
  /** Whether this item's route is currently active */
  isActive: boolean;
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
  /** Layout group identifier */
  instanceId: string;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * Single navigation item with animated active rail and interactive micro-motion
 */
export function SidebarNavItem({
  item,
  isActive,
  isCollapsed,
  instanceId,
}: SidebarNavItemProps) {
  const Icon = item.icon;

  const linkElement = (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      aria-label={isCollapsed ? item.name : undefined}
      className={cn(
        "group focus-visible:ring-ring relative flex h-10.5 items-center overflow-hidden rounded-xl text-[15px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2",
        isCollapsed ? "justify-center px-0" : "gap-3 px-3",
        isActive
          ? "text-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
      )}
    >
      {/* Animated Active Surface — subtle blue outline + soft translucent blue tint */}
      {isActive && (
        <motion.span
          layoutId={`sidebar-active-surface-${instanceId}`}
          transition={ACTIVE_INDICATOR_SPRING}
          aria-hidden="true"
          className="absolute inset-0 rounded-xl border border-blue-500/20 bg-blue-500/[0.07] dark:border-blue-400/22 dark:bg-blue-500/[0.09]"
        />
      )}

      {/* Subtle Animated Active Rail */}
      {isActive && (
        <motion.span
          layoutId={`sidebar-active-indicator-${instanceId}`}
          transition={ACTIVE_INDICATOR_SPRING}
          aria-hidden="true"
          className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-full bg-blue-600 dark:bg-blue-500"
        />
      )}

      {/* Interactive Content Wrapper */}
      <motion.span
        whileHover={{ x: isCollapsed ? 0 : 2 }}
        whileTap={{ scale: 0.97 }}
        transition={{ type: "spring", stiffness: 450, damping: 30 }}
        className={cn(
          "relative z-10 flex w-full items-center",
          isCollapsed ? "justify-center" : "gap-3",
        )}
      >
        <Icon
          aria-hidden="true"
          strokeWidth={isActive ? 2.1 : 1.85}
          className={cn(
            "h-5 w-5 shrink-0 transition-all duration-200 group-hover:scale-105 motion-reduce:transform-none",
            isActive
              ? "text-blue-600 dark:text-blue-400"
              : "text-muted-foreground group-hover:text-foreground",
          )}
        />

        {!isCollapsed && (
          <motion.span
            initial={false}
            animate={{ opacity: 1 }}
            transition={FADE_TRANSITION}
            className="truncate leading-snug tracking-[-0.01em] whitespace-nowrap"
          >
            {item.name}
          </motion.span>
        )}
      </motion.span>
    </Link>
  );

  return (
    <li>
      <SidebarTooltip label={item.name} enabled={isCollapsed}>
        {linkElement}
      </SidebarTooltip>
    </li>
  );
}
