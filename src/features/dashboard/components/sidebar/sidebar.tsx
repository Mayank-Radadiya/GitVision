/**
 * =============================================================================
 * SIDEBAR COMPONENT
 * =============================================================================
 *
 * Main sidebar component for the GitVision dashboard.
 *
 * @module Sidebar
 */

"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { LayoutGroup, motion } from "framer-motion";
import { useUser } from "@clerk/nextjs";
import { cn } from "@/shared/lib/utils";

import {
  SidebarProps,
  PRIMARY_NAVIGATION,
  SECONDARY_NAVIGATION,
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_WIDTH_EXPANDED,
  SIDEBAR_TRANSITION,
} from "./sidebar.constants";
import { useMobileSidebar } from "./sidebar.hooks";

import {
  SidebarLogo,
  SidebarNavSection,
  SidebarFooter,
  MobileMenuButton,
  MobileOverlay,
  MobileDrawer,
} from "./components";

// =============================================================================
// SIDEBAR CONTENT COMPONENT
// =============================================================================

interface SidebarContentProps {
  isCollapsed: boolean;
  onToggle: () => void;
  instanceId: string;
}

function SidebarContent({
  isCollapsed,
  onToggle,
  instanceId,
}: SidebarContentProps) {
  const { user } = useUser();

  return (
    <TooltipPrimitive.Provider delayDuration={150} skipDelayDuration={250}>
      <LayoutGroup id={`sidebar-nav-${instanceId}`}>
        <div className="flex h-full flex-col">
          {/* Header: Brand & Collapse/Expand Control */}
          <SidebarLogo isCollapsed={isCollapsed} onToggle={onToggle} />

          {/* Navigation Sections */}
          <nav
            aria-label="Sidebar navigation"
            className="flex flex-1 flex-col justify-between overflow-x-hidden overflow-y-auto py-3.5"
          >
            <SidebarNavSection
              label="Menu"
              items={PRIMARY_NAVIGATION}
              isCollapsed={isCollapsed}
              instanceId={instanceId}
            />

            <div className="mt-4">
              {isCollapsed && (
                <div
                  aria-hidden="true"
                  className="border-sidebar-border mx-auto mb-2.5 w-6 border-t"
                />
              )}
              <SidebarNavSection
                label="Settings"
                items={SECONDARY_NAVIGATION}
                isCollapsed={isCollapsed}
                instanceId={instanceId}
              />
            </div>
          </nav>

          {/* Footer: AI Credits, User Profile, Version & Theme */}
          <SidebarFooter user={user} isCollapsed={isCollapsed} />
        </div>
      </LayoutGroup>
    </TooltipPrimitive.Provider>
  );
}

// =============================================================================
// MAIN SIDEBAR COMPONENT
// =============================================================================

/**
 * Responsive sidebar with collapsible desktop rail and mobile drawer
 */
export default function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
  const { isMobileOpen, openMobile, closeMobile } = useMobileSidebar();

  return (
    <>
      {/* Mobile Drawer & Trigger */}
      <MobileMenuButton onClick={openMobile} />
      <MobileOverlay isOpen={isMobileOpen} onClose={closeMobile} />
      <MobileDrawer isOpen={isMobileOpen} onClose={closeMobile}>
        <SidebarContent
          isCollapsed={false}
          onToggle={onToggle}
          instanceId="mobile"
        />
      </MobileDrawer>

      {/* Desktop Rail */}
      <motion.aside
        aria-label="Primary sidebar"
        initial={false}
        animate={{
          width: isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED,
        }}
        transition={SIDEBAR_TRANSITION}
        className={cn(
          "bg-sidebar text-sidebar-foreground border-sidebar-border hidden h-screen overflow-hidden border-r md:fixed md:inset-y-0 md:left-0 md:z-50 md:block",
          "shadow-[1px_0_0_0_rgba(0,0,0,0.03)] dark:shadow-[4px_0_24px_-12px_rgba(0,0,0,0.65)]",
        )}
      >
        <SidebarContent
          isCollapsed={isCollapsed}
          onToggle={onToggle}
          instanceId="desktop"
        />
      </motion.aside>
    </>
  );
}
