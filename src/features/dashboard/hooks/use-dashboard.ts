import { trpc } from "@/src/lib/trpc/client";
import type { ChartWindowDays } from "../types/dashboard.types";

const DASHBOARD_STALE_TIME = 60_000;
const DASHBOARD_GC_TIME = 5 * 60_000;

// ─── Core consolidated query ──────────────────────────────────────────────────

/**
 * Single query that loads ALL dashboard data.
 * All derived hooks project from this one query — no extra HTTP calls.
 */
export const useDashboardData = () =>
  trpc.project.getDashboardData.useQuery(undefined, {
    staleTime: DASHBOARD_STALE_TIME,
    gcTime: DASHBOARD_GC_TIME,
  });

// ─── Derived hooks (each projects a slice of the consolidated data) ───────────

export const useDashboardInfo = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.stats, ...rest };
};

export const useUserProjects = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.projects, ...rest };
};

export const useCommitChart = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.commitChart, ...rest };
};

export const useLastCommitDate = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.lastCommitDate ?? null, ...rest };
};

export const useLanguageBreakdown = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.languages, ...rest };
};

export const useRecentChats = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.recentChats, ...rest };
};

export const useRecentCommits = () => {
  const { data, ...rest } = useDashboardData();
  return { data: data?.recentCommits, ...rest };
};

/**
 * Windowed commit activity query. For the default 7-day view, callers should
 * read the pre-fetched slice from `useCommitChart()` so initial load issues
 * zero extra requests.
 */
export const useCommitChartWindow = (days: ChartWindowDays) =>
  trpc.project.getCommitChart.useQuery(
    { days },
    {
      enabled: days !== 7,
      staleTime: DASHBOARD_STALE_TIME,
      gcTime: DASHBOARD_GC_TIME,
    },
  );

// ─── Standalone queries ───────────────────────────────────────────────────────

/**
 * The credit balance alone. Kept out of the consolidated query on purpose: the
 * sidebar renders on every page and the create-project gauge is the only
 * dashboard read on that page, so neither should pay for `getDashboardData`.
 */
export const useCredits = () =>
  trpc.project.getCredits.useQuery(undefined, {
    staleTime: DASHBOARD_STALE_TIME,
    gcTime: DASHBOARD_GC_TIME,
  });

/**
 * Full claim eligibility status for the sidebar credits card.
 */
export const useCreditClaimStatus = () =>
  trpc.credits.getClaimStatus.useQuery(undefined, {
    staleTime: DASHBOARD_STALE_TIME,
    gcTime: DASHBOARD_GC_TIME,
  });
