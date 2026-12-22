/**
 * =============================================================================
 * SIDEBAR USER PROFILE COMPONENT
 * =============================================================================
 *
 * Displays the current user's avatar, name, email, and sign-out action.
 *
 * @module Sidebar/components/SidebarUserProfile
 */

"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { SidebarSignOut } from "./SidebarSignOut";
import { SidebarTooltip } from "./SidebarTooltip";

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

interface UserData {
  /** User's full name */
  fullName: string | null;
  /** User's profile image URL */
  imageUrl: string;
  /** User's primary email address */
  primaryEmailAddress?: {
    emailAddress: string;
  } | null;
}

interface SidebarUserProfileProps {
  /** User data from Clerk */
  user: UserData;
  /** Whether sidebar is collapsed */
  isCollapsed: boolean;
}

// =============================================================================
// COMPONENT
// =============================================================================

/**
 * Compact user profile row with interactive hover state and email truncation
 */
export function SidebarUserProfile({
  user,
  isCollapsed,
}: SidebarUserProfileProps) {
  const displayName = user.fullName || "Account";
  const email = user.primaryEmailAddress?.emailAddress ?? "";

  const avatar = (
    <div className="relative shrink-0">
      <div className="ring-border/80 group-hover/profile:ring-primary/40 h-9 w-9 overflow-hidden rounded-full ring-1 transition-all duration-200 dark:ring-white/15">
        <Image
          src={user.imageUrl}
          alt={displayName}
          className="h-full w-full object-cover transition-transform duration-200 group-hover/profile:scale-105 motion-reduce:transform-none"
          width={36}
          height={36}
        />
      </div>
      <span
        className="border-sidebar absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 bg-emerald-500"
        title="Online"
        aria-label="Online"
      />
    </div>
  );

  if (isCollapsed) {
    return (
      <div className="flex flex-col items-center gap-2 py-0.5">
        <SidebarTooltip
          label={email ? `${displayName} (${email})` : displayName}
          side="right"
        >
          <motion.div
            whileHover={{ scale: 1.06 }}
            tabIndex={0}
            aria-label={displayName}
            className="group/profile focus-visible:ring-ring rounded-full outline-none focus-visible:ring-2"
          >
            {avatar}
          </motion.div>
        </SidebarTooltip>
        <SidebarSignOut isCollapsed />
      </div>
    );
  }

  return (
    <div className="group/profile hover:bg-sidebar-accent flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors duration-150">
      {avatar}

      <div className="min-w-0 flex-1">
        <p className="text-foreground truncate text-sm leading-tight font-medium">
          {displayName}
        </p>
        {email && (
          <p
            className="text-muted-foreground/80 truncate text-xs leading-tight"
            title={email}
          >
            {email}
          </p>
        )}
      </div>

      <SidebarSignOut isCollapsed={false} />
    </div>
  );
}
