"use client";

/**
 * New user empty state — calm minimalist 3-step guide (Connect → Index → Explore).
 */

import { memo } from "react";
import Link from "next/link";
import { ArrowRight, Compass, FolderGit2, Layers, Plus } from "lucide-react";

const STEPS = [
  {
    number: "01",
    title: "Connect",
    description:
      "Add any GitHub repository URL to import commits, files, and language stats.",
    icon: FolderGit2,
  },
  {
    number: "02",
    title: "Index",
    description:
      "Background indexing prepares your source code with live progress updates.",
    icon: Layers,
  },
  {
    number: "03",
    title: "Explore",
    description:
      "Browse code, track commit activity, and inspect repository health in one view.",
    icon: Compass,
  },
] as const;

function EmptyState() {
  return (
    <section
      aria-labelledby="start-guide-heading"
      className="border-border bg-card rounded-2xl border p-6 sm:p-7"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="start-guide-heading"
            className="text-foreground text-lg font-semibold tracking-tight"
          >
            Get started in 3 steps
          </h2>
          <p className="text-muted-foreground mt-1 max-w-md text-sm leading-relaxed">
            Connect your first repository to track files, commits, and tech stack.
          </p>
        </div>

        <Link
          href="/create-project"
          className="bg-primary text-primary-foreground focus-visible:ring-ring focus-visible:ring-offset-card inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium whitespace-nowrap shadow-[0_1px_12px_-2px_rgb(37_99_235_/_0.45)] transition-all duration-200 hover:bg-[#1d4ed8] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          aria-label="Connect a new repository"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Connect Repository
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <ol className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <li
              key={step.number}
              className="border-border bg-secondary/40 flex flex-col rounded-xl border p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/12 text-blue-600 dark:text-blue-400">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-muted-foreground font-mono text-xs font-medium">
                  {step.number}
                </span>
              </div>
              <h3 className="text-foreground text-sm font-semibold">
                {step.title}
              </h3>
              <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                {step.description}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default memo(EmptyState);
