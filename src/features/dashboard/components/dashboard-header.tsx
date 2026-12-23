"use client";

/**
 * Dashboard header — greeting with SSR-safe date, compact Cmd+K search trigger,
 * and electric blue "New Project" CTA.
 */

import { memo, useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { Search } from "lucide-react";
import { OPEN_COMMAND_EVENT } from "@/features/projects/components/project-view/workspace-navigation";
import QuickActions from "./quick-actions";

function formatLocalToday(): string {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function DashboardHeader() {
  const { user } = useUser();
  const firstName = user?.firstName || "there";

  // Guard against SSR/client timezone mismatch by formatting after mount.
  const [today, setToday] = useState<string>("");
  useEffect(() => {
    setToday(formatLocalToday());
  }, []);

  const openCommandPalette = () => {
    window.dispatchEvent(new Event(OPEN_COMMAND_EVENT));
  };

  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-foreground truncate pb-0.5 text-xl leading-snug font-semibold tracking-tight sm:text-2xl">
          Welcome back, {firstName}
        </h1>
        <p
          className="text-muted-foreground mt-0.5 min-h-5 text-sm leading-5"
          suppressHydrationWarning
        >
          {today || "\u00A0"}
        </p>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={openCommandPalette}
          className="border-border bg-card text-muted-foreground hover:border-blue-500/40 hover:text-foreground focus-visible:ring-ring inline-flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2.5 rounded-lg border px-3 text-sm transition-all duration-180 focus-visible:ring-2 focus-visible:outline-none sm:w-44 sm:flex-none"
          aria-label="Search projects and commands"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Search…</span>
          </span>
          <kbd className="border-border bg-secondary text-muted-foreground hidden shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] leading-none sm:inline-flex">
            ⌘K
          </kbd>
        </button>

        <QuickActions />
      </div>
    </header>
  );
}

export default memo(DashboardHeader);
