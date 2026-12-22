/**
 * =============================================================================
 * SIDEBAR SIGN OUT BUTTON COMPONENT
 * =============================================================================
 *
 * Sign out button with Clerk integration.
 *
 * @module Sidebar/components/SidebarSignOut
 */

"use client";

import { LogOut } from "lucide-react";
import { SignOutButton } from "@clerk/nextjs";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import { SidebarTooltip } from "./SidebarTooltip";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface SidebarSignOutProps {
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * Sign out button with tooltip and interactive icon motion
 */
export function SidebarSignOut({ isCollapsed }: SidebarSignOutProps) {
  return (
    <SignOutButton>
      <SidebarTooltip label="Sign out" side="right">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Sign out"
          className={cn(
            "group/signout text-muted-foreground/80 group-hover/profile:text-muted-foreground hover:bg-destructive/10 hover:text-destructive shrink-0 cursor-pointer rounded-lg transition-all duration-150 active:scale-[0.94] motion-reduce:transform-none",
            isCollapsed ? "h-8.5 w-8.5" : "h-8 w-8",
          )}
        >
          <LogOut
            className="h-4 w-4 transition-transform duration-200 group-hover/signout:translate-x-0.5 motion-reduce:transform-none"
            aria-hidden="true"
          />
        </Button>
      </SidebarTooltip>
    </SignOutButton>
  );
}
