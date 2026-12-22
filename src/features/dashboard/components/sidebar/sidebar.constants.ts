/**
 * =============================================================================
 * SIDEBAR CONSTANTS
 * =============================================================================
 *
 * This file contains all static configuration for the Sidebar component.
 * Centralizing these values makes it easy to:
 * - Add/remove/reorder navigation items
 * - Adjust animation timings
 * - Modify layout dimensions
 *
 * @module Sidebar/constants
 */

import {
  HomeIcon,
  PlusCircle,
  MessageSquare,
  Code2Icon,
  SettingsIcon,
  LucideIcon,
} from "lucide-react";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

/**
 * Represents a single navigation item in the sidebar
 */
export interface NavItem {
  /** Display name shown in the sidebar */
  name: string;
  /** Route path for navigation */
  href: string;
  /** Lucide icon component to display */
  icon: LucideIcon;
}

/**
 * Props passed to the Sidebar component from the parent layout
 */
export interface SidebarProps {
  /** Whether the sidebar is in collapsed (icon-only) state */
  isCollapsed: boolean;
  /** Callback to toggle collapsed/expanded state */
  onToggle: () => void;
}

// =============================================================================
// LAYOUT CONSTANTS
// =============================================================================

/** Sidebar width in pixels when collapsed (icon-only mode) */
export const SIDEBAR_WIDTH_COLLAPSED = 72;

/** Sidebar width in pixels when fully expanded */
export const SIDEBAR_WIDTH_EXPANDED = 256;

/** Current app version displayed in sidebar footer */
export const APP_VERSION = "v2.2.0";

// =============================================================================
// ANIMATION CONFIGURATION
// =============================================================================

/**
 * Synchronized ease-out curve for sidebar width and main content padding
 */
export const SIDEBAR_TRANSITION = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1] as const,
};

/**
 * Spring animation config for mobile drawer slide
 */
export const SIDEBAR_SPRING_CONFIG = {
  type: "spring" as const,
  stiffness: 340,
  damping: 32,
};

/**
 * Animation config for label fade/slide transitions
 */
export const FADE_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1] as const,
};

/**
 * Animation config for active indicator movement
 */
export const ACTIVE_INDICATOR_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
};

// =============================================================================
// NAVIGATION ITEMS
// =============================================================================

/**
 * Primary navigation items displayed in the "Menu" section
 * Order determines display order in the sidebar
 */
export const PRIMARY_NAVIGATION: NavItem[] = [
  {
    name: "Dashboard",
    href: "/dashboard",
    icon: HomeIcon,
  },
  {
    name: "Add Repository",
    href: "/create-project",
    icon: PlusCircle,
  },
  {
    name: "Chat",
    href: "/chat",
    icon: MessageSquare,
  },
  {
    name: "Code Viewer",
    href: "/code-viewer",
    icon: Code2Icon,
  },
];

/**
 * Account-level pages, rendered in their own section below the primary nav so
 * the app's daily work stays visually separate from configuration.
 */
export const SECONDARY_NAVIGATION: NavItem[] = [
  {
    name: "Settings",
    href: "/settings",
    icon: SettingsIcon,
  },
];
