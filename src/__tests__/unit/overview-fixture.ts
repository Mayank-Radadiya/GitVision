import { vi } from "vitest";
import type { OverviewDashboardProps } from "@/features/projects/components/project-view/overview";
import {
  activityBounds,
  buildActivity,
} from "@/features/projects/server/overview-logic";

export const widget = <T>(data: T) => ({
  data,
  fetching: false,
  failed: false,
  retry: vi.fn(),
});
const asOf = "2026-12-24T11:00:00Z";
export const shell = {
  projectId: "p1",
  projectName: "Twitter Solidity",
  githubUrl: "https://github.com/Mayank-Radadiya/Twitter_Solidity",
  createdAt: "2026-12-22T13:13:52.830Z",
  lastSyncedAt: "2026-12-23T04:00:49.988Z",
  syncStatus: "ready",
  embeddingStatus: "completed",
  syncVersion: "revision",
  asOf,
  progress: 100,
  hasError: false,
  primaryLanguage: "Solidity",
};
export const coverage = {
  storedFiles: 1,
  eligibleFiles: 1,
  indexedFiles: 1,
  canAskAI: true,
  state: "ready" as const,
  latestIndexedAt: "2026-12-22T13:13:58.502Z",
};
export const snapshot = {
  recordedAuthors: 1,
  recordedCommits: 1,
  lastCommitAt: "2025-04-11T15:44:14Z",
  fileLanguages: [{ language: "Solidity", files: 1 }],
  recent: [],
};
export const props: OverviewDashboardProps = {
  shell,
  window: 30,
  onWindowChange: vi.fn(),
  onNavigate: vi.fn(),
  onOpenDetails: vi.fn(),
  activity: widget(
    buildActivity(
      30,
      activityBounds(30, new Date(asOf)),
      [],
      1,
      1,
      snapshot.lastCommitAt,
    ),
  ),
  coverage: widget(coverage),
  backlog: widget({
    openIssues: 0,
    closedIssues: 0,
    openPullRequests: 0,
    closedPullRequests: 0,
  }),
  snapshot: widget(snapshot),
};
