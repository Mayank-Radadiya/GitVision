"use client";

/**
 * Quick action — electric blue "New Project" primary CTA button.
 * Uses #2563eb with #ffffff text (5.17:1 WCAG AA contrast).
 */

import { memo } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

function QuickActions() {
  return (
    <Link
      href="/create-project"
      className="group bg-primary text-primary-foreground focus-visible:ring-ring focus-visible:ring-offset-background inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium whitespace-nowrap shadow-[0_1px_12px_-2px_rgb(37_99_235_/_0.45)] transition-all duration-200 hover:bg-[#1d4ed8] hover:shadow-[0_2px_18px_-2px_rgb(37_99_235_/_0.58)] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.98] motion-reduce:transform-none"
      aria-label="Create new project"
    >
      <Plus
        className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:rotate-90 motion-reduce:transform-none"
        aria-hidden="true"
      />
      <span>New Project</span>
    </Link>
  );
}

export default memo(QuickActions);
