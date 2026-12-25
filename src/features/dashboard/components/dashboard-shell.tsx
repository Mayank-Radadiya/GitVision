"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MotionPreferences } from "@/shared/components/motion-preferences";
import { CommandPalette } from "./command-palette";
import Sidebar from "./sidebar/sidebar";
import {
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_WIDTH_EXPANDED,
} from "./sidebar/sidebar.constants";

interface DashboardShellProps {
  children: React.ReactNode;
}

/**
 * Client chrome for the (main) route group. Owns the sidebar collapse state
 * and the Cmd/Ctrl+B shortcut, mounts the Cmd/Ctrl+K palette, then composes the
 * fixed Sidebar + content column. `children` is a server-rendered page slot
 * passed through untouched, so pages under this shell stay server components
 * and are not pulled into the client bundle.
 */
export function DashboardShell({ children }: DashboardShellProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Handle keyboard shortcut (Cmd/Ctrl + B)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // Inside /code-viewer/[projectId] or the project Files workspace tab,
      // Cmd/Ctrl+B toggles the file explorer rail instead of collapsing the
      // outer dashboard sidebar.
      if (
        /^\/code-viewer\/[^/]+/.test(window.location.pathname) ||
        (/^\/dashboard\/user-project\/[^/]+/.test(window.location.pathname) &&
          new URLSearchParams(window.location.search).get("section") ===
            "files")
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setIsCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const sidebarWidth = isCollapsed
    ? SIDEBAR_WIDTH_COLLAPSED
    : SIDEBAR_WIDTH_EXPANDED;

  return (
    <MotionPreferences>
      <div className="relative min-h-screen">
        <a
          href="#workspace-content"
          className="focus:bg-card focus:text-foreground sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-110 focus:rounded-lg focus:px-4 focus:py-3 focus:text-sm focus:font-medium"
        >
          Skip to content
        </a>
        {/* The Sidebar renders both the fixed desktop rail and the mobile
          drawer internally — mounting it once avoids duplicated mobile
          triggers/overlays. */}
        <Sidebar
          isCollapsed={isCollapsed}
          onToggle={() => setIsCollapsed(!isCollapsed)}
        />

        {/* ⌘K palette (F-08). Portalled out of this tree, so where it sits here
          only decides that it mounts once for the whole route group. */}
        <CommandPalette />

        {/* Shared clearance for every mobile route, including Settings. Keep
          this row in flow so page headings never sit behind the menu. */}
        <div className="bg-sidebar/95 border-sidebar-border sticky top-0 z-40 flex h-(--app-mobile-header-height) items-center border-b pr-4 pl-(--app-mobile-header-clearance) backdrop-blur-sm md:hidden">
          <Link
            href="/dashboard"
            className="rounded-md text-sm font-semibold tracking-tight"
          >
            GitVision
          </Link>
        </div>

        {/* Main content - desktop padding only; none on mobile (the sidebar is
          hidden below md, so a static paddingLeft would push content
          off-screen). The width is injected via CSS var so it stays in sync
          with SIDEBAR_WIDTH_* constants. */}
        <main
          id="workspace-content"
          tabIndex={-1}
          className="min-h-(--app-viewport-height) min-w-0 transition-[padding-left] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:pl-(--sidebar-w)"
          style={{ "--sidebar-w": `${sidebarWidth}px` } as React.CSSProperties}
        >
          <div className="h-full">{children}</div>
        </main>
      </div>
    </MotionPreferences>
  );
}
