"use client";

/**
 * Tech stack breakdown — filterable by individual project or across all repos.
 * Computes weighted percentages client-side from `projects[].languages` so
 * filtering is instantaneous with zero extra requests.
 */

import { memo, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, Code2 } from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  useLanguageBreakdown,
  useUserProjects,
} from "@/features/dashboard/hooks/use-dashboard";
import type { LanguageEntry } from "@/features/dashboard/types/dashboard.types";

const LANG_COLORS: Record<string, string> = {
  TypeScript: "#3B82F6",
  TSX: "#6366F1",
  JavaScript: "#EAB308",
  JSX: "#F59E0B",
  Python: "#22C55E",
  Go: "#06B6D4",
  Rust: "#F97316",
  Java: "#EF4444",
  Ruby: "#DC2626",
  CSS: "#818CF8",
  SCSS: "#EC4899",
  HTML: "#F97316",
  JSON: "#FB7185",
  Markdown: "#14B8A6",
  Shell: "#4ADE80",
  SQL: "#F59E0B",
  YAML: "#EF4444",
  "C++": "#60A5FA",
  C: "#94A3B8",
  "C#": "#22C55E",
  PHP: "#A78BFA",
  Swift: "#F43F5E",
  Kotlin: "#A855F7",
  Dart: "#0EA5E9",
  Vue: "#34D399",
  Svelte: "#F97316",
};

const FALLBACK_COLOR = "#64748B";

function aggregateProjectLanguages(entries: LanguageEntry[]): LanguageEntry[] {
  const byName = new Map<string, { color: string | null; size: number }>();
  for (const lang of entries) {
    const prev = byName.get(lang.name);
    byName.set(lang.name, {
      color: lang.color ?? prev?.color ?? null,
      size: (prev?.size ?? 0) + lang.size,
    });
  }
  const total = [...byName.values()].reduce((s, v) => s + v.size, 0);
  if (total === 0) return [];
  return [...byName.entries()]
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 6)
    .map(([name, { color, size }]) => ({
      name,
      color,
      size,
      percentage: Math.round((size / total) * 1000) / 10,
    }));
}

function LanguageBreakdown() {
  const { data: globalLangs, isLoading, isError } = useLanguageBreakdown();
  const { data: projects } = useUserProjects();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");

  const repoList = projects ?? [];
  const effectiveProjectId =
    selectedProjectId === "all" ||
    repoList.some((p) => p.id === selectedProjectId)
      ? selectedProjectId
      : "all";

  const selectedProject = useMemo(
    () =>
      effectiveProjectId === "all"
        ? null
        : (repoList.find((p) => p.id === effectiveProjectId) ?? null),
    [effectiveProjectId, repoList],
  );

  const topLangs = useMemo(() => {
    if (effectiveProjectId === "all") {
      return (globalLangs ?? []).slice(0, 6);
    }
    return aggregateProjectLanguages(selectedProject?.languages ?? []);
  }, [effectiveProjectId, globalLangs, selectedProject]);

  return (
    <section
      aria-labelledby="tech-stack-heading"
      className="border-border bg-card rounded-2xl border p-5 transition-colors duration-200 hover:border-blue-500/25"
    >
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Code2
            className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
            aria-hidden="true"
          />
          <h2
            id="tech-stack-heading"
            className="text-foreground truncate text-sm font-semibold tracking-tight"
          >
            Tech Stack
          </h2>
        </div>

        {!isLoading && repoList.length > 0 && (
          <div className="relative shrink-0">
            <select
              value={effectiveProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              title={selectedProject?.projectName ?? "All projects"}
              aria-label="Filter tech stack by project"
              className="border-border/80 bg-transparent text-muted-foreground hover:border-blue-500/35 hover:text-foreground focus-visible:ring-ring h-7 max-w-36 cursor-pointer appearance-none overflow-hidden rounded-lg border pr-6 pl-2 text-[11px] font-medium text-ellipsis transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="all" className="bg-popover text-popover-foreground">
                All projects
              </option>
              {repoList.map((repo) => (
                <option
                  key={repo.id}
                  value={repo.id}
                  className="bg-popover text-popover-foreground"
                >
                  {repo.projectName}
                </option>
              ))}
            </select>
            <ChevronDown
              className="text-muted-foreground pointer-events-none absolute top-1/2 right-1.5 h-3 w-3 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-2.5 w-full rounded-full" />
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-4 w-full rounded" />
            ))}
          </div>
        </div>
      ) : isError ? (
        <p className="text-muted-foreground py-4 text-center text-xs">
          Couldn&apos;t load tech stack right now.
        </p>
      ) : topLangs.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-xs">
          No languages detected yet
        </p>
      ) : (
        <div className="space-y-3.5">
          <div className="bg-secondary flex h-2.5 w-full overflow-hidden rounded-full">
            {topLangs.map((entry) => (
              <motion.div
                key={entry.name}
                layout
                initial={false}
                animate={{ width: `${entry.percentage}%` }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  backgroundColor:
                    entry.color || LANG_COLORS[entry.name] || FALLBACK_COLOR,
                  minWidth: entry.percentage > 0 ? "3px" : "0",
                }}
                title={`${entry.name}: ${entry.percentage}%`}
              />
            ))}
          </div>

          <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
            {topLangs.map((entry) => (
              <li
                key={entry.name}
                className="flex min-w-0 items-center gap-2 text-xs leading-snug"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      entry.color || LANG_COLORS[entry.name] || FALLBACK_COLOR,
                  }}
                />
                <span className="text-foreground/90 truncate" title={entry.name}>
                  {entry.name}
                </span>
                <span className="text-muted-foreground ml-auto shrink-0 tabular-nums">
                  {entry.percentage}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default memo(LanguageBreakdown);
