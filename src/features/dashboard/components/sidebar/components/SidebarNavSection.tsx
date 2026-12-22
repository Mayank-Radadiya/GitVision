/**
 * =============================================================================
 * SIDEBAR NAVIGATION SECTION COMPONENT
 * =============================================================================
 *
 * Groups navigation items under a semantic section and list.
 *
 * @module Sidebar/components/SidebarNavSection
 */

"use client";

import { useId } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { NavItem } from "../sidebar.constants";
import { SidebarNavItem } from "./SidebarNavItem";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface SidebarNavSectionProps {
  /** Section label (e.g., "Menu", "Settings") */
  label: string;
  /** Array of navigation items to render */
  items: NavItem[];
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
  /** Unique layout scope so desktop and mobile active indicators never collide */
  instanceId?: string;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * Navigation section with accessible label and semantic list
 */
export function SidebarNavSection({
  label,
  items,
  isCollapsed,
  instanceId = "desktop",
}: SidebarNavSectionProps) {
  const pathname = usePathname();
  const headingId = useId();

  return (
    <section
      aria-labelledby={!isCollapsed ? headingId : undefined}
      aria-label={isCollapsed ? label : undefined}
      className={cn(isCollapsed ? "px-2" : "px-3")}
    >
      {/* Section Label - Hidden when collapsed */}
      {!isCollapsed && (
        <h2
          id={headingId}
          className="text-muted-foreground/65 mb-2 px-3 text-xs font-semibold tracking-wide select-none"
        >
          {label}
        </h2>
      )}

      {/* Navigation Items */}
      <ul className="space-y-1">
        {items.map((item) => (
          <SidebarNavItem
            key={item.name}
            item={item}
            isActive={
              pathname === item.href || pathname.startsWith(`${item.href}/`)
            }
            isCollapsed={isCollapsed}
            instanceId={instanceId}
          />
        ))}
      </ul>
    </section>
  );
}
