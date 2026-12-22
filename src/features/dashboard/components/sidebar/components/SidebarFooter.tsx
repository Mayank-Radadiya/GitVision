/**
 * =============================================================================
 * SIDEBAR FOOTER COMPONENT
 * =============================================================================
 *
 * Bottom section of the sidebar containing:
 * - AI Credits meter
 * - User profile & sign out
 * - App version & theme toggle
 *
 * @module Sidebar/components/SidebarFooter
 */

"use client";

import { cn } from "@/shared/lib/utils";
import ModeToggle from "@/shared/components/theme/mode-toggle";
import { APP_VERSION } from "../sidebar.constants";
import { SidebarUserProfile, SidebarCredits } from "./";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface UserData {
  fullName: string | null;
  imageUrl: string;
  primaryEmailAddress?: {
    emailAddress: string;
  } | null;
}

interface SidebarFooterProps {
  /** User data from Clerk (null if not signed in) */
  user: UserData | null | undefined;
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * Sidebar footer with aligned credits card, user profile, and compact utility row
 */
export function SidebarFooter({ user, isCollapsed }: SidebarFooterProps) {
  return (
    <div
      className={cn(
        "border-sidebar-border flex shrink-0 flex-col gap-2.5 border-t pt-2.5 pb-3",
        isCollapsed ? "px-2" : "px-3",
      )}
    >
      {/* AI Credits */}
      <SidebarCredits isCollapsed={isCollapsed} />

      {/* User Profile */}
      {user && <SidebarUserProfile user={user} isCollapsed={isCollapsed} />}

      {/* Version & Theme Toggle Row */}
      <div
        className={cn(
          "border-sidebar-border/60 flex items-center border-t pt-2",
          isCollapsed ? "justify-center" : "justify-between px-1",
        )}
      >
        {!isCollapsed && (
          <span className="text-muted-foreground/55 font-mono text-xs select-none">
            {APP_VERSION}
          </span>
        )}
        <ModeToggle className="border-border/70 hover:bg-sidebar-accent size-8 rounded-lg border bg-transparent ring-0 backdrop-blur-none dark:border-white/[0.08]" />
      </div>
    </div>
  );
}
