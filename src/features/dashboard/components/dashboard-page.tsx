"use client";

/**
 * Dashboard page orchestrator — minimalist layout matching HEAD proportions.
 *
 * Hierarchy:
 * 1. Header (greeting, date, Cmd+K trigger, New Project CTA)
 * 2. 4 glowing Stat Cards (Projects, Files, Commits, Ready)
 * 3. 2-column workspace (lg:grid-cols-5: 3/5 Your Projects | 2/5 Insights)
 *    - Left: Your Projects (searchable, sortable, airy minimal rows)
 *    - Right: Commit Activity, Tech Stack, Needs Attention
 */

import { useEffect, useMemo } from "react";
import toast from "react-hot-toast";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { isSearchableIndexingStatus } from "@/src/lib/indexing-status";
import {
  useDashboardData,
  useDashboardInfo,
} from "@/features/dashboard/hooks/use-dashboard";
import DashboardHeader from "./dashboard-header";
import StatsSection from "./stats-section/stats-section";
import ProjectList from "./project-list/project-list";
import CommitChart from "./commit-chart";
import LanguageBreakdown from "./language-breakdown";
import NeedsAttention from "./needs-attention";

const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.02,
    },
  },
};

const staggerItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
  },
};

export default function DashboardPage() {
  const reduced = useReducedMotion();
  const { data: dashboard, isLoading, isError, refetch } = useDashboardData();
  const { data: stats } = useDashboardInfo();

  const readyCount = useMemo(
    () =>
      (dashboard?.projects ?? []).filter((p) =>
        isSearchableIndexingStatus(p.embeddingStatus),
      ).length,
    [dashboard?.projects],
  );

  const indexedFilesCount = useMemo(
    () =>
      (dashboard?.projects ?? []).reduce(
        (sum, p) => sum + (p.indexedFileCount ?? 0),
        0,
      ),
    [dashboard?.projects],
  );

  useEffect(() => {
    if (isError) {
      toast.error("Failed to load dashboard data. Please refresh.");
    }
  }, [isError]);

  return (
    <motion.div
      className="mx-auto min-h-(--app-viewport-height) max-w-350 space-y-6 px-5 pt-6 pb-8 md:p-6 lg:p-8"
      variants={staggerContainer}
      initial={reduced ? false : "hidden"}
      animate="visible"
    >
      {/* 1. Header */}
      <motion.div variants={staggerItem}>
        <DashboardHeader />
      </motion.div>

      {isError && (
        <motion.div
          variants={staggerItem}
          role="alert"
          className="border-status-bad/30 bg-status-bad-bg flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
        >
          <p className="text-foreground text-xs leading-relaxed font-medium">
            Couldn&apos;t load your dashboard data. Showing cached or empty
            sections until the connection recovers.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="border-border bg-card text-foreground hover:bg-secondary focus-visible:ring-ring inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg border px-3 text-xs font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
          >
            Retry
          </button>
        </motion.div>
      )}

      {/* 2. 4 Glowing Stat Cards */}
      <motion.div variants={staggerItem}>
        <StatsSection
          stats={stats}
          readyCount={readyCount}
          indexedFilesCount={
            dashboard?.projects ? indexedFilesCount : undefined
          }
          isLoading={isLoading}
          isError={isError}
        />
      </motion.div>

      {/* 3. Main Content: 2-column grid matching HEAD's 3/5 | 2/5 split */}
      <motion.div
        variants={staggerItem}
        className="grid grid-cols-1 gap-6 lg:grid-cols-5"
      >
        {/* Left column (3/5): Your Projects */}
        <div className="lg:col-span-3">
          <ProjectList />
        </div>

        {/* Right column (2/5): Calm Insights */}
        <div className="space-y-5 lg:col-span-2">
          <CommitChart />
          <LanguageBreakdown />
          <NeedsAttention />
        </div>
      </motion.div>
    </motion.div>
  );
}
