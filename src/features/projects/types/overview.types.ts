import type {
  getOverviewShell,
  getActivity,
  getBacklog,
  getCoverage,
  getSnapshot,
} from "../server/overview";
import type { ProjectWindow } from "../components/project-view/workspace-navigation";

export type OverviewShell = NonNullable<
  Awaited<ReturnType<typeof getOverviewShell>>
>;
export type OverviewSections = {
  activity: Awaited<ReturnType<typeof getActivity>>;
  backlog: Awaited<ReturnType<typeof getBacklog>>;
  coverage: Awaited<ReturnType<typeof getCoverage>>;
  snapshot: Awaited<ReturnType<typeof getSnapshot>>;
};
export type SectionResult<T> = { ok: true; data: T } | { ok: false };
export type OverviewStreams = {
  [K in keyof OverviewSections]?: Promise<SectionResult<OverviewSections[K]>>;
};
export interface WorkspaceSeed {
  shell: OverviewShell;
  scope: string;
  days: ProjectWindow;
  streams: OverviewStreams;
}
