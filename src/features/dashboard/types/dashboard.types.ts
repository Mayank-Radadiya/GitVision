/**
 * Dashboard shared type definitions.
 * Single source of truth for all dashboard-related interfaces.
 */

// ─── API Response Types ──────────────────────────────────────────────────────

/** Stats returned by `project.getDashboardData` */
export interface DashboardStats {
  totalProjects: number;
  totalCommits: number;
  totalFiles: number;
  userCredits: number;
}

/** Single language entry for the breakdown chart — matches DB schema in db/schema.ts */
export interface LanguageEntry {
  name: string;
  color: string | null;
  size: number;
  percentage: number;
}

/** Enriched project row returned by `project.getDashboardData` */
export interface DashboardProject {
  id: string;
  projectName: string;
  githubUrl: string;
  star: number;
  forks: number;
  totalCommits: number;
  totalBranches: number;
  totalContributors: number;
  totalFiles: number;
  languages: LanguageEntry[] | null;
  embeddingStatus: string;
  syncStatus?: string;
  lastSyncError?: string | null;
  lastSyncedCommitSha?: string | null;
  embeddingProgress: number;
  indexedFileCount: number;
  totalFileCount: number;
  embeddingError: string | null;
  lastEmbeddingAttempt: Date | null;
  lastSyncedAt: Date | null;
  lastCommitDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Daily commit count for the chart */
export interface CommitChartPoint {
  date: string;
  commits: number;
}

/** Recent chat row returned by `project.getDashboardData` */
export interface DashboardRecentChat {
  id: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  updatedAt: Date;
  preview: string | null;
}

/** Recent commit row returned by `project.getDashboardData` */
export interface DashboardRecentCommit {
  id: string;
  commitHash: string;
  message: string;
  aiSummary: string | null;
  authorName: string;
  authorAvatar: string | null;
  authorDate: Date;
  projectId: string;
  projectName: string;
}

/** Single open issue/PR item (used on project detail views / standalone endpoint) */
export interface AttentionItem {
  id: string;
  title: string;
  issueNumber: number;
  isPullRequest: boolean;
  authorLogin: string;
  authorAvatar: string | null;
  projectId: string;
  projectName: string;
  githubUpdatedAt: Date;
}

/** Data returned by `project.getNeedsAttention` */
export interface NeedsAttentionData {
  openIssuesCount: number;
  openPRsCount: number;
  items: AttentionItem[];
}

// ─── Component Props Types ───────────────────────────────────────────────────

/** Sort options for the project list */
export type ProjectSortKey = "recent" | "name" | "commits" | "synced";

export interface ProjectSortOption {
  value: ProjectSortKey;
  label: string;
}

/** Allowed day windows for the dashboard commit activity chart */
export type ChartWindowDays = 7 | 30 | 90;
